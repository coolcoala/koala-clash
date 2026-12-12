import AppKit
import Darwin

// Only reopen the bundle that launched us. Different copies can share a bundle ID.
private func executable(of pid: pid_t) -> URL? {
    var buffer = [CChar](repeating: 0, count: 4 * Int(MAXPATHLEN))
    guard proc_pidpath(pid, &buffer, UInt32(buffer.count)) > 0 else { return nil }
    return URL(fileURLWithPath: String(cString: buffer)).resolvingSymlinksInPath()
}

private struct Host {
    let pid: pid_t
    let binary: URL
    let bundle: URL
    let identifier: String

    init?() {
        let args = CommandLine.arguments
        guard args.count == 4, let parent = pid_t(args[1]), parent > 1, parent == getppid(),
              let program = executable(of: parent),
              program == URL(fileURLWithPath: args[2]).resolvingSymlinksInPath()
        else { return nil }

        pid = parent
        binary = program
        bundle = program.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        guard bundle.pathExtension == "app",
              let id = Bundle(url: bundle)?.bundleIdentifier, !id.isEmpty
        else { return nil }
        identifier = id
        guard isInstalled, executable(of: getpid()) == helper else { return nil }
    }

    private var helper: URL {
        bundle.appendingPathComponent("Contents/Resources/files/koala-status")
    }

    var isInstalled: Bool {
        // Read the current plist even if the bundle was replaced while we were in the menu bar.
        let plist = bundle.appendingPathComponent("Contents/Info.plist")
        guard let bytes = try? Data(contentsOf: plist),
              let info = try? PropertyListSerialization.propertyList(from: bytes, format: nil) as? [String: Any]
        else { return false }
        return info["CFBundleIdentifier"] as? String == identifier
            && info["CFBundleExecutable"] as? String == binary.lastPathComponent
            && bundle.appendingPathComponent("Contents/MacOS").appendingPathComponent(binary.lastPathComponent) == binary
            && binary.resolvingSymlinksInPath() == binary
            && FileManager.default.isExecutableFile(atPath: binary.path)
    }

    func matches(_ app: NSRunningApplication) -> Bool {
        app.processIdentifier != pid && app.processIdentifier != getpid()
            && app.bundleIdentifier == identifier
            && app.executableURL?.resolvingSymlinksInPath() == binary
    }

    var running: Bool {
        NSRunningApplication.runningApplications(withBundleIdentifier: identifier).contains(where: matches)
    }

    // One helper per installed bundle and login user. The OS releases the lock on exit.
    func lock() -> Int32 {
        var info = stat()
        guard stat(bundle.path, &info) == 0 else { return -1 }
        let name = "koala-status-\(info.st_dev)-\(info.st_ino).lock"
        let path = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        let fd = open(path.path, O_CREAT | O_RDWR | O_CLOEXEC | O_NOFOLLOW, 0o600)
        guard fd >= 0 else { return -1 }
        guard flock(fd, LOCK_EX | LOCK_NB) == 0 else {
            close(fd)
            return -1
        }
        return fd
    }
}

@MainActor
private final class Status: NSObject, NSApplicationDelegate {
    let host: Host
    let russian = CommandLine.arguments[3].lowercased().hasPrefix("ru")
    let title = "Koala Clash · Mihomo"
    let menu = NSMenu()
    let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    private var parentExit: DispatchSourceProcess?
    private var runningApps: NSKeyValueObservation?
    private var launch: UUID?
    private var pending: String?

    init(host: Host) { self.host = host }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard let button = item.button, getppid() == host.pid else { exit(1) }
        let image = NSImage(systemSymbolName: "network", accessibilityDescription: title)
        image?.isTemplate = true
        button.image = image
        button.toolTip = title
        menu.autoenablesItems = false
        menu.addItem(withTitle: title, action: nil, keyEquivalent: "").isEnabled = false
        menu.addItem(.separator())
        menu.addItem(withTitle: russian ? "Открыть" : "Open", action: #selector(wake), keyEquivalent: "o").target = self
        menu.addItem(withTitle: russian ? "Выход" : "Quit", action: #selector(quit), keyEquivalent: "q").target = self
        item.menu = menu

        NSWorkspace.shared.notificationCenter.addObserver(
            self, selector: #selector(didLaunch), name: NSWorkspace.didLaunchApplicationNotification, object: nil
        )
        // Accessory apps can be absent from didLaunch notifications. Observe the
        // workspace as well, without periodically waking to poll the process list.
        runningApps = NSWorkspace.shared.observe(\.runningApplications, options: [.new]) { [weak self] _, _ in
            DispatchQueue.main.async {
                if self?.host.running == true { NSApp.terminate(nil) }
            }
        }
        let source = DispatchSource.makeProcessSource(identifier: host.pid, eventMask: .exit, queue: .main)
        parentExit = source
        source.setEventHandler { [weak self] in self?.parentDidExit() }
        source.resume()
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in
            // A cancelled handoff must never leave a duplicate menu.
            if self?.parentExit != nil { NSApp.terminate(nil) }
        }
        do {
            try FileHandle.standardOutput.write(contentsOf: Data("READY\n".utf8))
            try FileHandle.standardOutput.close()
        } catch {
            exit(1)
        }
    }

    private func parentDidExit() {
        parentExit?.cancel()
        parentExit = nil
        if host.running { NSApp.terminate(nil); return }
        if let pending { open(pending) }
    }

    @objc private func didLaunch(_ note: Notification) {
        if let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
           host.matches(app) {
            NSApp.terminate(nil)
        }
    }

    @objc private func wake() { open("--koala-wake") }
    @objc private func quit() { open("--koala-wake-quit") }

    private func open(_ argument: String) {
        guard launch == nil else { return }
        guard parentExit == nil else { pending = argument; return }
        guard host.isInstalled else { failed(); return }
        let id = UUID()
        launch = id
        for entry in menu.items where entry.action != nil { entry.isEnabled = false }
        let config = NSWorkspace.OpenConfiguration()
        config.arguments = [argument]
        config.activates = argument == "--koala-wake"
        config.promptsUserIfNeeded = false
        NSWorkspace.shared.openApplication(at: host.bundle, configuration: config) { [weak self] app, error in
            DispatchQueue.main.async {
                guard let self, self.launch == id else { return }
                if error == nil, let app, self.host.matches(app) {
                    NSApp.terminate(nil)
                } else {
                    self.failed()
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
            guard let self, self.launch == id else { return }
            if self.host.running { NSApp.terminate(nil) } else { self.failed() }
        }
    }

    private func failed() {
        launch = nil
        for entry in menu.items where entry.action != nil { entry.isEnabled = true }
        let alert = NSAlert()
        alert.messageText = russian ? "Не удалось открыть Koala Clash" : "Could not open Koala Clash"
        alert.informativeText = russian
            ? "Проверьте, что приложение доступно, и повторите попытку."
            : "Check that the application is still installed and try again."
        alert.runModal()
    }
}

@main
private struct KoalaStatus {
    @MainActor
    static func main() {
        guard let host = Host() else { exit(1) }
        let lock = host.lock()
        guard lock >= 0 else { exit(1) }
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        let status = Status(host: host)
        app.delegate = status
        withExtendedLifetime(status) { app.run() }
    }
}
