// VibeDesk, Apache-2.0. Schreibprogramm und Tabelle.
import UIKit
import WebKit

/// Beide Programme sind mitgelieferte Webseiten (writer.html, sheet.html) und laufen ohne Netz. Bedient werden sie wie jede
/// andere Seite ueber `WebSurface`. Hier liegen Dateien, Entwuerfe, PDF und Drucken.
final class OfficeContent: DeskContent, WKNavigationDelegate, WKScriptMessageHandler {
    enum Kind { case writer, sheet }
    private let kind: Kind, surface: WebSurface, note = UILabel()
    private var url: URL?, stamp: Date?, draftName: String
    private var isForeign = false, lost: [String] = []
    private(set) var isReady = false
    private var changes = 0, isWriting = false, draftTimer: Timer?
    private var isDirty = false { didSet { if isDirty != oldValue { refresh() } } }
    private var home: URL? { Bundle.main.url(forResource: kind == .writer ? "writer" : "sheet", withExtension: "html") }
    private var ending: String { kind == .writer ? "docx" : "xlsx" }

    init(_ kind: Kind, _ p: [String: String]) {
        self.kind = kind; draftName = p["draft"] ?? UUID().uuidString
        let c = WebHub.shared.makeConfiguration()
        surface = WebSurface(configuration: c)
        super.init(frame: .zero)
        // Schwach gehalten, sonst hielten sich Fenster und Seite gegenseitig fest
        c.userContentController.add(WeakHandler(self), contentWorld: .page, name: "vdOffice")
        url = p["path"].flatMap(FileStore.resolve)
        addSubview(surface); WebHub.shared.add(surface)
        surface.webView.navigationDelegate = self
        surface.onOpen = { [weak self] u, _ in self?.desktop?.browse(u.absoluteString) }
        note.text = "Wird geöffnet …"; note.textColor = Theme.dim; note.font = Theme.font(14); note.textAlignment = .center; addSubview(note)
        refresh(); start()
    }
    required init?(coder: NSCoder) { fatalError() }

    static func opens(_ u: URL) -> DeskApp? {
        switch u.pathExtension.lowercased() {
        case "docx": return .writer
        case "xlsx", "csv", "tsv": return .sheet
        default: return nil
        }
    }

    private func start() { isReady = false; note.isHidden = false; if let home { surface.webView.loadFileURL(home, allowingReadAccessTo: home.deletingLastPathComponent()) } }
    private func refresh() { title = (url?.lastPathComponent ?? (kind == .writer ? "Neues Dokument" : "Neue Tabelle")) + (isDirty ? " (nicht gesichert)" : "") }
    override func layoutSubviews() { super.layoutSubviews(); surface.desktop = desktop; surface.frame = bounds; note.frame = bounds }
    override func focusChanged(_ f: Bool) { surface.isActive = f; if f { call("Office.focus()") } else { writeDraft() } }

    // MARK: Seite

    /// Ruft die Seite. Fehler kommen als lesbarer Satz von dort.
    private func call(_ s: String, _ a: [String: Any] = [:], done: ((Result<Any?, Error>) -> Void)? = nil) {
        surface.webView.callAsyncJavaScript("return await \(s)", arguments: a, in: nil, in: .page) { r in
            switch r {
            case .success(let v): done?(.success(v is NSNull ? nil : v))
            case .failure(let e): done?(.failure(FileStore.Problem((e as NSError).userInfo["WKJavaScriptExceptionMessage"].map { "\($0)".replacingOccurrences(of: "Error: ", with: "") } ?? e.localizedDescription)))
            }
        }
    }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        // Ungesichertes von der letzten Sitzung hat Vorrang vor der Datei
        let draft = FileStore.fm.fileExists(atPath: draftURL.path)
        guard let u = draft ? draftURL : url else { ready(); return }
        stamp = url.flatMap(FileStore.modified)
        do {
            let size = (try u.resourceValues(forKeys: [.fileSizeKey])).fileSize ?? 0
            guard size < 60_000_000 else { throw FileStore.Problem("Die Datei ist zu groß.") }
            let d = try Data(contentsOf: u)
            call("Office.load(b, n)", ["b": d.base64EncodedString(), "n": draft ? "x.\(ending)" : u.lastPathComponent]) { [weak self] r in
                guard let self else { return }
                switch r {
                case .success(let v):
                    let v = v as? [String: Any]
                    // Ein Entwurf ist von uns, die Datei dahinter kann trotzdem fremd sein
                    self.isForeign = draft ? self.url != nil : v?["own"] as? Bool != true && !self.isCSV
                    self.lost = v?["lost"] as? [String] ?? []
                    if draft { self.isDirty = true; self.changes += 1 }
                    self.ready()
                case .failure(let e): self.failed(u, e)
                }
            }
        } catch { failed(u, error) }
    }
    private var isCSV: Bool { url.map { ["csv", "tsv"].contains($0.pathExtension.lowercased()) } ?? false }
    private func ready() { isReady = true; note.isHidden = true; if kind == .writer { call("Office.spelling(on)", ["on": Prefs.checksSpelling]) }; if desktop?.front === self { surface.isActive = true; call("Office.focus()") } }
    private func failed(_ u: URL, _ e: Error) {
        let name = url?.lastPathComponent ?? "Entwurf"
        // Die Datei bleibt, wie sie ist. Ein leeres Fenster unter ihrem Namen koennte sie ueberschreiben.
        if u == draftURL { try? FileStore.fm.moveItem(at: u, to: FileStore.free("Entwurf.\(ending)", in: FileStore.documents)); FileStore.changed() }
        url = nil; draftName = UUID().uuidString; ready(); refresh()
        desktop?.ask("„\(name)“ lässt sich nicht öffnen", e.localizedDescription, buttons: ["OK"]) { _, _ in }
    }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let u = a.request.url; if u?.isFileURL == true, u?.lastPathComponent == home?.lastPathComponent { decisionHandler(.allow); return }
        decisionHandler(.cancel); if let u, ["http", "https"].contains(u.scheme) { desktop?.browse(u.absoluteString) }
    }
    /// iOS hat die Seite wegen Speichermangel beendet: neu laden, der Entwurf bringt den Stand zurueck.
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { isWriting = false; start() }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let b = m.body as? [String: Any] else { return }
        if b["dirty"] != nil { changes += 1; isDirty = true; planDraft() }
        if let s = b["say"] as? String { desktop?.say(s) }
        let text = b["text"] as? String ?? ""
        if b["menu"] != nil { showMenu(wrong: kind == .writer ? text : "") }
        switch b["ask"] as? String {
        case "image": pickImage()
        case "link": desktop?.ask("Link", "Leer lassen, um einen Link zu entfernen.", field: "https://", buttons: ["Abbrechen", "Einfügen"]) { [weak self] i, s in if i == 1 { self?.call("Office.link(s)", ["s": s == "https://" ? "" : s]) } }
        case "find": desktop?.ask("In der Tabelle suchen", field: text, buttons: ["Abbrechen", "Suchen"]) { [weak self] i, s in if i == 1 { self?.call("Office.find(s)", ["s": s]) } }
        case "head", "foot":
            let k = b["ask"] as? String ?? "", name = k == "head" ? "Kopfzeile" : "Fußzeile"
            desktop?.ask(name, "Ein | trennt links, Mitte und rechts. [Seite] und [Seiten] werden zu Zahlen.", field: text, buttons: ["Abbrechen", "Übernehmen"]) { [weak self] i, s in if i == 1 { self?.call("Office.setFrame(k, s)", ["k": k, "s": s]) } }
        case "spell":
            let words = b["words"] as? [String] ?? []
            call("Office.spelled(w, b)", ["w": words, "b": words.filter { !Self.isSpelled($0) }])
        case "chart": desktop?.ask("Titel des Diagramms", field: text, buttons: ["Abbrechen", "Übernehmen"]) { [weak self] i, s in if i == 1 { self?.call("Office.chartTitle(s)", ["s": s]) } }
        case "rename": desktop?.ask("Blatt umbenennen", field: text, buttons: ["Abbrechen", "Umbenennen"]) { [weak self] i, s in if i == 1 { self?.call("Office.rename(s)", ["s": s]) } }
        default: break
        }
    }
    private func pickImage() {
        (desktop?.open(.files, payload: ["pick": "one"]) as? FilesContent)?.onPick = { [weak self] urls in
            guard let self, let u = urls.first else { return }
            guard let d = try? Data(contentsOf: u), d.count < 40_000_000 else { self.desktop?.say("Dieses Bild ist zu groß oder nicht lesbar."); return }
            self.call("Office.picture(n, t, b)", ["n": u.lastPathComponent, "t": FileStore.mime(u), "b": d.base64EncodedString()])
        }
    }
    // MARK: Rechtschreibung

    private static let checker = UITextChecker()
    /// Deutsch und Englisch, soweit iOS die Woerterbuecher hat
    static let languages: [String] = ["de", "en"].compactMap { l in
        let all = UITextChecker.availableLanguages.filter { $0.hasPrefix(l) }
        return all.first { $0 == Locale.current.identifier } ?? all.first { ["de_DE", "en_US"].contains($0) } ?? all.first
    }
    static func isSpelled(_ w: String) -> Bool {
        let r = NSRange(location: 0, length: (w as NSString).length)
        return languages.isEmpty || languages.contains { checker.rangeOfMisspelledWord(in: w, range: r, startingAt: 0, wrap: false, language: $0).location == NSNotFound }
    }
    private static func guesses(_ w: String) -> [String] {
        let r = NSRange(location: 0, length: (w as NSString).length)
        var seen = Set<String>()
        return Array(languages.flatMap { (checker.guesses(forWordRange: r, in: w, language: $0) ?? []).prefix(4) }.filter { seen.insert($0).inserted }.prefix(5))
    }
    private func showMenu(wrong: String) {
        guard let desktop else { return }
        var m = [MenuItem(title: "Ausschneiden", shortcut: "⌘X") { [weak self] in self?.copy(cut: true) }, MenuItem(title: "Kopieren", shortcut: "⌘C") { [weak self] in self?.copy(cut: false) }, MenuItem(title: "Einfügen", shortcut: "⌘V") { [weak self] in self?.paste() }]
        if !wrong.isEmpty {
            let g = Self.guesses(wrong)
            var top = g.map { s in MenuItem(title: s) { [weak self] in self?.call("Office.replaceWord(s)", ["s": s]) } }
            if g.isEmpty { top.append(MenuItem(title: "Kein Vorschlag", isEnabled: false) {}) }
            top.append(MenuItem(title: "„\(wrong)“ lernen") { [weak self] in UITextChecker.learnWord(wrong); self?.call("Office.learned(w)", ["w": wrong]) })
            m = top + [.separator] + m
        }
        if kind == .sheet { m.append(.separator); for (t, a) in [("Zeile darüber einfügen", "insRow"), ("Spalte links einfügen", "insCol"), ("Zeilen löschen", "delRow"), ("Spalten löschen", "delCol")] { m.append(command(t, a)) } }
        desktop.showMenu(m, at: desktop.pointer)
    }
    private func command(_ t: String, _ a: String, _ shortcut: String = "") -> MenuItem { MenuItem(title: t, shortcut: shortcut) { [weak self] in self?.act(a) } }
    private func act(_ a: String, _ v: String = "") { call("Office.act(a, v)", ["a": a, "v": v]) }

    // MARK: Entwurf

    private var draftURL: URL { FileStore.drafts.appendingPathComponent(draftName) }
    override var payload: [String: String] {
        writeDraft()
        var p = ["draft": draftName]; if let url { p["path"] = FileStore.store(url) }
        return p
    }
    private func planDraft() {
        guard draftTimer == nil else { return }
        draftTimer = Timer.scheduledTimer(withTimeInterval: 3, repeats: false) { [weak self] _ in self?.draftTimer = nil; self?.writeDraft() }
    }
    private var drafted = 0, isClosed = false
    private func writeDraft() {
        guard isReady, isDirty, drafted != changes, !isWriting else { return }
        isWriting = true; let now = changes
        // Beim Wechsel in eine andere App laesst iOS uns damit noch kurz weitermachen
        var task = UIBackgroundTaskIdentifier.invalid
        let end = { if task != .invalid { UIApplication.shared.endBackgroundTask(task); task = .invalid } }
        task = UIApplication.shared.beginBackgroundTask { end() }
        call("Office.save('x.\(ending)', true)") { [weak self] r in
            defer { end() }
            guard let self else { return }; self.isWriting = false
            guard !self.isClosed, self.isDirty, case .success(let v) = r, let d = (v as? String).flatMap({ Data(base64Encoded: $0) }) else { return }
            if (try? d.write(to: self.draftURL, options: .atomic)) != nil { self.drafted = now }
            if self.changes != now { self.planDraft() }
        }
    }

    // MARK: Sichern

    private func openPanel() {
        (desktop?.open(.files, payload: ["pick": "one"]) as? FilesContent)?.onPick = { [weak self] u in if let u = u.first { FilesContent.open(u, in: self?.desktop) } }
    }
    func save(as new: Bool = false, then: (() -> Void)? = nil) {
        guard isReady else { return }
        guard let url, !new else {
            let name = url.map { $0.deletingPathExtension().lastPathComponent } ?? "Ohne Titel"
            desktop?.ask(kind == .writer ? "Dokument sichern" : "Tabelle sichern", "Es landet unter „Dateien“ in „Dokumente“.", field: "\(name).\(ending)", buttons: ["Abbrechen", "Sichern"]) { [weak self] i, s in
                guard i == 1, let self else { return }
                var n = FileNames.sanitize(s)
                let e = (n as NSString).pathExtension.lowercased(), fits = e == self.ending || (self.kind == .sheet && (e == "csv" || e == "tsv"))
                if !fits { n += "." + self.ending }
                self.write(FileStore.free(n, in: FileStore.documents), then)
            }
            return
        }
        let copy = FileStore.free(url.deletingPathExtension().lastPathComponent + ".\(ending)", in: url.deletingLastPathComponent())
        func ask(_ t: String, _ m: String, _ replace: String = "Ersetzen") { desktop?.ask(t, m, buttons: ["Abbrechen", replace, "Kopie sichern"]) { [weak self] i, _ in if i == 1 { self?.write(url, then) } else if i == 2 { self?.write(copy, then) } } }
        if let now = FileStore.modified(url), let stamp, abs(now.timeIntervalSince(stamp)) > 0.01 { ask("Datei wurde inzwischen geändert", "„\(url.lastPathComponent)“ hat auf dem iPhone einen neueren Stand."); return }
        if isForeign {
            ask("Datei aus einem anderen Programm", (lost.isEmpty ? "" : "Beim Ersetzen gehen verloren: \(lost.joined(separator: ", ")). ") + "Abstände, Ränder und besondere Formate können sich ändern. Mit einer Kopie bleibt „\(url.lastPathComponent)“ unverändert."); return
        }
        if isCSV {
            call("Office.csvLoses()") { [weak self] r in
                guard let self else { return }
                if case .success(let v) = r, let l = v as? [String], !l.isEmpty { ask("Als CSV sichern?", "In einer CSV-Datei gehen verloren: \(l.joined(separator: ", ")). Eine Kopie wird als Excel-Datei gesichert.", "Als CSV") } else { self.write(url, then) }
            }
            return
        }
        write(url, then)
    }
    private func write(_ u: URL, _ then: (() -> Void)?) {
        let now = changes
        call("Office.save(n)", ["n": u.lastPathComponent]) { [weak self] r in
            guard let self else { return }
            do {
                guard let d = (try r.get() as? String).flatMap({ Data(base64Encoded: $0) }), !d.isEmpty else { throw FileStore.Problem("Die Seite hat nichts geliefert.") }
                try d.write(to: u, options: .atomic)
                self.url = u; self.stamp = FileStore.modified(u); self.isForeign = false; self.lost = []
                if self.changes == now { self.isDirty = false; try? FileStore.fm.removeItem(at: self.draftURL) }
                self.refresh(); FileStore.changed(); then?()
            } catch { self.desktop?.ask("Sichern fehlgeschlagen", error.localizedDescription, buttons: ["OK"]) { _, _ in } }
        }
    }
    override func close(_ done: @escaping () -> Void) {
        guard isDirty else { done(); return }
        desktop?.ask("Änderungen sichern?", "„\(url?.lastPathComponent ?? "Ohne Titel")“ ist noch nicht gesichert.", buttons: ["Abbrechen", "Verwerfen", "Sichern"]) { [weak self] i, _ in
            if i == 1 { self?.isDirty = false; done() } else if i == 2 { self?.save(then: done) }
        }
    }
    override func closed() {
        isClosed = true; draftTimer?.invalidate(); try? FileStore.fm.removeItem(at: draftURL)
        surface.webView.configuration.userContentController.removeAllScriptMessageHandlers(); surface.webView.navigationDelegate = nil; surface.webView.loadHTMLString("", baseURL: nil)
    }

    // MARK: PDF und Drucken

    /// A4, Text laeuft wie beim Drucken um. Fuer die Tabelle baut die Seite vorher eine Druckfassung.
    func pdf(_ done: @escaping (Data?) -> Void) {
        let render: (Bool, [String: [String]]) -> Void = { [weak self] wide, frame in
            guard let self else { done(nil); return }
            let page = wide ? CGRect(x: 0, y: 0, width: 841.8, height: 595.2) : CGRect(x: 0, y: 0, width: 595.2, height: 841.8), r = UIPrintPageRenderer()
            r.addPrintFormatter(self.surface.webView.viewPrintFormatter(), startingAtPageAt: 0)
            r.setValue(page, forKey: "paperRect"); r.setValue(page.insetBy(dx: self.kind == .writer ? 70.9 : 34, dy: self.kind == .writer ? 70.9 : 34), forKey: "printableRect")
            let d = NSMutableData(); UIGraphicsBeginPDFContextToData(d, page, [kCGPDFContextTitle as String: self.url?.deletingPathExtension().lastPathComponent ?? "VibeDesk"])
            let n = r.numberOfPages; r.prepare(forDrawingPages: NSRange(location: 0, length: n))
            for i in 0..<n { UIGraphicsBeginPDFPage(); r.drawPage(at: i, in: UIGraphicsGetPDFContextBounds()); OfficeContent.drawFrame(frame, page, i + 1, n) }
            UIGraphicsEndPDFContext(); done(n > 0 ? d as Data : nil)
        }
        if kind == .writer { call("Office.frame()") { r in render(false, (try? r.get()) as? [String: [String]] ?? [:]) }; return }
        call("Office.print()") { r in
            guard case .success(let v) = r, let v = v as? [String: Any] else { done(nil); return }
            if v["cut"] as? Bool == true { Desk.shared.desktop.say("Nur die ersten 5.000 Zeilen passen in das PDF.") }
            render(v["wide"] as? Bool ?? false, [:])
        }
    }
    /// Kopf- und Fusszeile sitzen wie in der Word-Datei 1,25 cm vom Rand.
    private static func drawFrame(_ frame: [String: [String]], _ page: CGRect, _ number: Int, _ count: Int) {
        for (k, parts) in frame { for (i, p) in parts.enumerated() where !p.isEmpty && i < 3 {
            let s = NSMutableParagraphStyle(); s.alignment = i == 0 ? .left : i == 1 ? .center : .right; s.lineBreakMode = .byTruncatingTail
            let t = p.replacingOccurrences(of: "[Seiten]", with: "\(count)").replacingOccurrences(of: "[Seite]", with: "\(number)")
            (t as NSString).draw(in: CGRect(x: 70.9, y: k == "head" ? 35.4 : page.height - 47, width: page.width - 141.8, height: 13), withAttributes: [.font: UIFont(name: "Arial", size: 9) ?? UIFont.systemFont(ofSize: 9), .paragraphStyle: s, .foregroundColor: UIColor.black])
        } }
    }
    private func exportPDF() {
        pdf { [weak self] d in
            let u = FileStore.free((self?.url?.deletingPathExtension().lastPathComponent ?? "Ohne Titel") + ".pdf", in: FileStore.documents)
            guard let d, (try? d.write(to: u, options: .atomic)) != nil else { self?.desktop?.say("Das PDF ließ sich nicht erstellen."); return }
            FileStore.changed(); self?.desktop?.say("„\(u.lastPathComponent)“ liegt in Dokumente.", action: ("Öffnen", { FilesContent.open(u, in: self?.desktop) }))
        }
    }
    private func printOut() { pdf { [weak self] d in guard let d else { self?.desktop?.say("Drucken geht gerade nicht."); return }; Desk.shared.printOut(d, name: self?.url?.lastPathComponent ?? "VibeDesk") } }

    override var menus: [(title: String, items: [MenuItem])] {
        let file: [MenuItem] = [
            MenuItem(title: kind == .writer ? "Neues Dokument" : "Neue Tabelle", shortcut: "⌘N") { [weak self] in self?.new() },
            MenuItem(title: "Öffnen …", shortcut: "⌘O") { [weak self] in self?.openPanel() },
            MenuItem(title: "Sichern", shortcut: "⌘S") { [weak self] in self?.save() },
            MenuItem(title: "Sichern unter …", shortcut: "⇧⌘S") { [weak self] in self?.save(as: true) }, .separator,
            MenuItem(title: "Als PDF sichern") { [weak self] in self?.exportPDF() },
            MenuItem(title: "Drucken …", shortcut: "⌘P") { [weak self] in self?.printOut() },
            MenuItem(title: "An iPhone-App senden …", isEnabled: url != nil && !isDirty) { [weak self] in if let u = self?.url { Desk.shared.share([u]) } },
        ]
        let edit: [MenuItem] = [
            command("Rückgängig", "undo", "⌘Z"), command("Wiederholen", "redo", "⇧⌘Z"), .separator,
            MenuItem(title: "Ausschneiden", shortcut: "⌘X") { [weak self] in self?.copy(cut: true) },
            MenuItem(title: "Kopieren", shortcut: "⌘C") { [weak self] in self?.copy(cut: false) },
            MenuItem(title: "Einfügen", shortcut: "⌘V") { [weak self] in self?.paste() }, .separator,
            command("Suchen", "find", "⌘F"),
        ]
        let view: [MenuItem] = [
            MenuItem(title: "Größer", shortcut: "⌘+") { [weak self] in self?.zoom(1.1) },
            MenuItem(title: "Kleiner", shortcut: "⌘-") { [weak self] in self?.zoom(1 / 1.1) },
            MenuItem(title: "Originalgröße", shortcut: "⌘0") { [weak self] in self?.zoom(0) },
        ]
        var all: [(title: String, items: [MenuItem])] = [("Datei", file), ("Bearbeiten", edit)]
        if kind == .writer { all.append(("Seite", [MenuItem(title: "Rechtschreibung prüfen", isOn: Prefs.checksSpelling) { [weak self] in
            Prefs.checksSpelling.toggle(); self?.desktop?.contents(OfficeContent.self).filter { $0.kind == .writer }.forEach { $0.call("Office.spelling(on)", ["on": Prefs.checksSpelling]) }
        }, .separator, command("Seitenumbruch", "break", "⌘↩"), .separator, command("Kopfzeile …", "head"), command("Fußzeile …", "foot"), command("Seitenzahl ein oder aus", "pageNumber")])) }
        if kind == .sheet {
            let table: [MenuItem] = [
                command("Neues Blatt", "addSheet"), MenuItem(title: "Blatt löschen") { [weak self] in self?.call("Office.removeSheet()") }, .separator,
                command("Zellen verbinden oder trennen", "merge"), command("Bis hier fixieren oder lösen", "freeze"),
            ]
            all.append(("Tabelle", table))
        }
        all.append(("Ansicht", view))
        return all
    }
    private func new() { desktop?.open(kind == .writer ? .writer : .sheet) }
    private func zoom(_ f: CGFloat) { surface.webView.pageZoom = f == 0 ? 1 : min(3, max(0.4, surface.webView.pageZoom * f)) }

    override func key(_ k: KeyStroke) -> Bool {
        guard isReady else { return true }
        if k.isShortcut("s") { save(); return true }
        if k.isShortcut("s", shift: true) { save(as: true); return true }
        if k.isShortcut("o") { openPanel(); return true }
        if k.isShortcut("n") { new(); return true }
        if k.isShortcut("p") { printOut(); return true }
        if k.isCommand, !k.modifiers.contains(.option), ["+", "-", "0"].contains(k.key) { zoom(k.key == "+" ? 1.1 : k.key == "-" ? 1 / 1.1 : 0); return true }
        surface.key(k); return true
    }
    override func text(_ s: String) { if isReady { surface.text(s, code: Desk.shared.lastCode(for: s)) } }
    override func copy(cut: Bool) { surface.copy(cut: cut) }
    override func paste() { surface.paste() }

    #if DEBUG
    var web: WebSurface { surface }
    #endif
}

private final class WeakHandler: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?
    init(_ t: WKScriptMessageHandler) { target = t }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { target?.userContentController(c, didReceive: m) }
}
