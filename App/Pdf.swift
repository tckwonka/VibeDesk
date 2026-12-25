// VibeDesk, Apache-2.0.
//
// PDF lesen, markieren, beschriften, ausfuellen und unterschreiben. PDFKit liest, zeichnet und sichert die Dateien.
// Seine fertige Ansicht `PDFView` braucht Beruehrungen, die es auf dem Monitor nicht gibt, deshalb gibt es hier eine eigene.
import UIKit
import PDFKit

enum PdfTool { case select, highlight, text, pen, sign }

/// Alle Seiten untereinander. Gezeichnet werden nur die sichtbaren.
final class PdfPages: UIScrollView, PointerTarget {
    weak var owner: PdfContent?
    var document: PDFDocument? { didSet { relayout() } }
    private(set) var zoom: CGFloat = 1
    var tool = PdfTool.select { didSet { picked = nil; if tool != .select { selection = nil } } }
    var selection: PDFSelection? { didSet { showMarks() } }
    var found: [PDFSelection] = [] { didSet { showMarks() } }
    var picked: (page: PDFPage, note: PDFAnnotation)? { didSet { showMarks() } }
    private var frames: [CGRect] = [], scale: CGFloat = 1, laidOut = CGSize.zero
    private var tiles: [Int: UIImageView] = [:], sharp: Set<Int> = [], timer: Timer?
    private let marks = UIView(), ink = CAShapeLayer()
    private var drag: Drag?
    private enum Drag { case text(PDFPage, CGPoint), pen(Int, [CGPoint]), move(PDFPage, PDFAnnotation, CGRect, CGPoint), click(CGPoint) }

    init() {
        super.init(frame: .zero)
        contentInsetAdjustmentBehavior = .never; backgroundColor = Theme.bar
        marks.isUserInteractionEnabled = false; addSubview(marks)
        ink.fillColor = nil; ink.lineCap = .round; ink.lineJoin = .round; marks.layer.addSublayer(ink)
    }
    required init?(coder: NSCoder) { fatalError() }

    // MARK: Lage

    private func map(_ i: Int) -> PageMap? {
        guard let p = document?.page(at: i) else { return nil }
        return PageMap(box: p.bounds(for: .cropBox), rotation: p.rotation, scale: scale)
    }
    func relayout() {
        let n = document?.pageCount ?? 0, w = bounds.width
        laidOut = bounds.size
        guard n > 0, w > 0 else { return }
        let share = contentSize.height > 0 ? (contentOffset.y + bounds.height / 2) / contentSize.height : 0
        scale = 1
        let sizes = (0..<n).map { map($0)?.size ?? .zero }, widest = max(1, sizes.map(\.width).max() ?? 1)
        scale = min(1.5, max(0.1, (w - 32) / widest)) * zoom
        let full = max(w, widest * scale + 32)
        var y: CGFloat = 16
        frames = sizes.map { s in
            let r = CGRect(x: ((full - s.width * scale) / 2).rounded(), y: y, width: (s.width * scale).rounded(), height: (s.height * scale).rounded())
            y = r.maxY + 14; return r
        }
        let old = contentSize
        contentSize = CGSize(width: full, height: y + 2)
        if old.height > 0 { contentOffset = CGPoint(x: max(0, (full - w) / 2), y: min(max(0, share * contentSize.height - bounds.height / 2), max(0, contentSize.height - bounds.height))) }
        sharp = []; showMarks(); setNeedsLayout()
    }
    func setZoom(_ f: CGFloat) { zoom = f == 0 ? 1 : min(6, max(0.3, zoom * f)); relayout() }
    override func layoutSubviews() {
        super.layoutSubviews()
        if laidOut.width != bounds.width { relayout() }
        let near = bounds.insetBy(dx: 0, dy: -bounds.height / 2)
        let want = Set(frames.indices.filter { frames[$0].intersects(near) })
        for (i, v) in tiles where !want.contains(i) { v.removeFromSuperview(); tiles[i] = nil; sharp.remove(i) }
        for i in want {
            let v: UIImageView = tiles[i] ?? { () -> UIImageView in let v = UIImageView(); v.backgroundColor = .white; v.layer.borderWidth = 0.5; v.layer.borderColor = UIColor(white: 0.5, alpha: 0.5).cgColor; insertSubview(v, belowSubview: marks); tiles[i] = v; return v }()
            v.frame = frames[i]
        }
        if !want.isSubset(of: sharp), timer == nil {
            // Je Durchgang eine Seite, damit der Zeiger beim Blaettern nicht stockt
            timer = Timer.scheduledTimer(withTimeInterval: 0.01, repeats: false) { [weak self] _ in self?.timer = nil; self?.drawNext() }
        }
        owner?.scrolled()
    }
    private func drawNext() {
        let middle = bounds.midY
        guard let i = tiles.keys.filter({ !sharp.contains($0) }).min(by: { abs(frames[$0].midY - middle) < abs(frames[$1].midY - middle) }) else { return }
        draw(i); setNeedsLayout()
    }
    private func draw(_ i: Int) {
        guard let p = document?.page(at: i), let v = tiles[i] else { return }
        sharp.insert(i)
        let k = min(max(1, traitCollection.displayScale), 4096 / max(frames[i].width, frames[i].height, 1))
        v.image = p.thumbnail(of: CGSize(width: frames[i].width * k, height: frames[i].height * k), for: .cropBox)
    }
    /// Nach einer Aenderung an der Seite sofort neu zeichnen.
    func refresh(_ p: PDFPage?) { if let p, let i = document?.index(for: p), i != NSNotFound { draw(i) }; showMarks() }

    var currentPage: Int { frames.lastIndex { $0.minY <= contentOffset.y + bounds.height * 0.4 } ?? 0 }
    func show(page i: Int) { guard let f = frames[safe: i] else { return }; contentOffset.y = min(max(0, f.minY - 12), max(0, contentSize.height - bounds.height)) }
    func show(_ s: PDFSelection) {
        guard let p = s.pages.first, let i = document?.index(for: p), let m = map(i), let f = frames[safe: i] else { return }
        let r = m.toView(s.bounds(for: p)).offsetBy(dx: f.minX, dy: f.minY)
        if !bounds.insetBy(dx: 0, dy: 40).contains(r) { contentOffset = CGPoint(x: min(max(0, r.midX - bounds.width / 2), max(0, contentSize.width - bounds.width)), y: min(max(0, r.midY - bounds.height / 3), max(0, contentSize.height - bounds.height))) }
    }
    /// Bildpunkt im Inhalt zu Seite und Punkt darauf. Zwischen den Seiten zaehlt die naechste.
    func locate(_ q: CGPoint) -> (index: Int, page: PDFPage, point: CGPoint)? {
        guard let i = frames.indices.min(by: { gap(frames[$0], q.y) < gap(frames[$1], q.y) }), let p = document?.page(at: i), let m = map(i) else { return nil }
        return (i, p, m.toPage(CGPoint(x: q.x - frames[i].minX, y: q.y - frames[i].minY)))
    }
    private func gap(_ f: CGRect, _ y: CGFloat) -> CGFloat { max(0, max(f.minY - y, y - f.maxY)) }
    /// Stelle auf der Seite im Inhalt der Ansicht, fuer Tests und Markierungen.
    func place(_ r: CGRect, on p: PDFPage) -> CGRect? {
        guard let i = document?.index(for: p), let m = map(i), let f = frames[safe: i] else { return nil }
        return m.toView(r).offsetBy(dx: f.minX, dy: f.minY)
    }

    private func showMarks() {
        marks.subviews.forEach { $0.removeFromSuperview() }
        func add(_ s: PDFSelection, _ c: UIColor) {
            for l in s.selectionsByLine() { for p in l.pages { if let r = place(l.bounds(for: p), on: p) { let v = UIView(frame: r); v.backgroundColor = c; marks.addSubview(v) } } }
        }
        for s in found.prefix(300) { add(s, UIColor.systemYellow.withAlphaComponent(0.35)) }
        if let selection { add(selection, Theme.selection) }
        if let picked, let r = place(picked.note.bounds, on: picked.page) {
            let v = UIView(frame: r.insetBy(dx: -4, dy: -4)); v.layer.borderColor = Theme.accent.cgColor; v.layer.borderWidth = 1.5; v.layer.cornerRadius = 3; marks.addSubview(v)
        }
    }

    // MARK: Zeiger

    var takesDrag: Bool { tool == .pen || tool == .highlight }
    private func note(at q: CGPoint) -> (page: PDFPage, note: PDFAnnotation)? {
        guard let l = locate(q) else { return nil }
        return l.page.annotations.last { $0.shouldDisplay && PdfContent.reacts($0) && $0.bounds.insetBy(dx: -2, dy: -2).contains(l.point) }.map { (l.page, $0) }
    }
    func pointer(_ e: PointerEvent, at q: CGPoint) {
        if e.button == .right { if e.phase == .up { owner?.showMenu(at: q) }; return }
        guard e.button == .left else { return }
        switch e.phase {
        case .down: owner?.focusPages(); down(e, q)
        case .move: moved(q)
        case .up: up(q)
        }
    }
    private func down(_ e: PointerEvent, _ q: CGPoint) {
        guard let l = locate(q) else { return }
        switch tool {
        case .pen: drag = .pen(l.index, [q]); drawInk([q])
        case .text, .sign: drag = .click(q)
        case .select, .highlight:
            if tool == .select, let n = note(at: q) {
                if PdfContent.isMovable(n.note) { selection = nil; picked = n; drag = .move(n.page, n.note, n.note.bounds, l.point) } else { picked = nil; drag = .click(q) }
                return
            }
            picked = nil
            if e.modifiers.contains(.shift), case .text(let p, let a)? = lastText { drag = .text(p, a); moved(q); return }
            lastText = .text(l.page, l.point); drag = lastText
            selection = e.clicks == 2 ? l.page.selectionForWord(at: l.point) : e.clicks == 3 ? l.page.selectionForLine(at: l.point) : nil
        }
    }
    private var lastText: Drag?
    private func moved(_ q: CGPoint) {
        switch drag {
        case .text(let page, let a)?:
            guard let l = locate(q), l.page !== page || hypot(l.point.x - a.x, l.point.y - a.y) > 2 else { return }
            // Rueckwaerts markieren: PDFKit erwartet den Anfang zuerst
            let back = (document?.index(for: l.page) ?? 0) < (document?.index(for: page) ?? 0)
            selection = back ? document?.selection(from: l.page, at: l.point, to: page, at: a) : document?.selection(from: page, at: a, to: l.page, at: l.point)
        case .pen(let i, var points)?: points.append(q); drag = .pen(i, points); drawInk(points)
        case .move(let page, let n, let r, let a)?:
            guard let l = locate(q), l.page === page else { return }
            n.bounds = r.offsetBy(dx: l.point.x - a.x, dy: l.point.y - a.y); showMarks()
        default: break
        }
    }
    private func up(_ q: CGPoint) {
        defer { drag = nil; ink.path = nil }
        switch drag {
        case .text?: if tool == .highlight, let s = selection { owner?.highlight(s); selection = nil }
        case .pen(let i, let points)?:
            guard let p = document?.page(at: i), let m = map(i), let f = frames[safe: i] else { return }
            owner?.addInk([points.map { m.toPage(CGPoint(x: $0.x - f.minX, y: $0.y - f.minY)) }], on: p, width: 2)
        case .move(let page, let n, let r, _)?:
            if n.bounds != r { let now = n.bounds; n.bounds = r; owner?.change(page, undo: { n.bounds = r }, redo: { n.bounds = now }) } else { owner?.tapped(page, n) }
        case .click(let a)?:
            guard hypot(q.x - a.x, q.y - a.y) < 6, let l = locate(q) else { return }
            if tool == .text { owner?.askText(on: l.page, at: l.point) } else if tool == .sign { owner?.placeSignature(on: l.page, at: l.point) }
            else if let n = note(at: q) { owner?.tapped(n.page, n.note) }
        default: break
        }
    }
    private func drawInk(_ p: [CGPoint]) {
        let b = UIBezierPath(); b.move(to: p[0]); p.dropFirst().forEach(b.addLine)
        CATransaction.begin(); CATransaction.setDisableActions(true)
        ink.strokeColor = owner?.color.cgColor; ink.lineWidth = 2 * scale; ink.path = b.cgPath
        CATransaction.commit()
    }
    func hover(_ p: CGPoint?, modifiers: Modifiers) -> Cursor {
        guard let p else { return .arrow }
        switch tool {
        case .pen, .sign, .text: return .cross
        case .highlight: return .text
        case .select:
            if let n = note(at: p) { return PdfContent.isMovable(n.note) ? .move : .hand }
            guard let l = locate(p), frames[l.index].contains(p) else { return .arrow }
            return .text
        }
    }
    func wheel(_ d: CGPoint, at p: CGPoint, modifiers: Modifiers) -> Bool {
        if !modifiers.isDisjoint(with: [.command, .control]) { setZoom(exp(-d.y / 300)) } else { scrollBy(d) }
        return true
    }
}

final class PdfContent: DeskContent {
    private let pages = PdfPages(), bar = UIView(), status = UILabel(), search = DeskText(singleLine: true, font: Theme.font(13), hint: "Suchen")
    private var tools: UIStackView!, toolButtons: [(PdfTool, DeskButton)] = [], colorButton: DeskButton!
    private var url: URL?, stamp: Date?, draftName: String, draftTimer: Timer?, toldAboutSize = false, wasEncrypted = false
    private var isDirty = false { didSet { if isDirty != oldValue { refresh() } } }
    private var undos: [Step] = [], redos: [Step] = [], hits: [PDFSelection] = [], hit = -1, searched = ""
    private struct Step { let page: PDFPage?; let undo: () -> Void, redo: () -> Void }
    private var isSearching = false, isSearchFocused = false, isFront = false
    private(set) var color = UIColor(rgb: 0x1F4E9E)
    private static let colors: [(String, UInt32)] = [("Blau", 0x1F4E9E), ("Schwarz", 0x111111), ("Rot", 0xC0392B), ("Grün", 0x2E7D32)]
    private var fontSize: CGFloat = 12

    init(_ p: [String: String]) {
        draftName = p["draft"] ?? UUID().uuidString + ".pdf"
        super.init(frame: .zero)
        pages.owner = self; bar.backgroundColor = Theme.bar
        func tool(_ t: PdfTool, _ s: String, _ n: String) -> DeskButton {
            let b = DeskButton(symbol: s, name: n) { [weak self] in self?.choose(t) }
            toolButtons.append((t, b)); return b
        }
        colorButton = DeskButton(symbol: "circle.fill", name: "Farbe") { [weak self] in self?.chooseColor() }
        tools = UIStackView(row: [
            tool(.select, "cursorarrow", "Auswählen"), tool(.highlight, "highlighter", "Text markieren"), tool(.text, "textformat", "Text einfügen"),
            tool(.pen, "pencil.tip", "Stift"), tool(.sign, "signature", "Unterschreiben"), colorButton,
            DeskButton(symbol: "arrow.uturn.backward", name: "Rückgängig") { [weak self] in self?.undo() },
            DeskButton(symbol: "minus.magnifyingglass", name: "Kleiner") { [weak self] in self?.pages.setZoom(1 / 1.2) },
            DeskButton(symbol: "plus.magnifyingglass", name: "Größer") { [weak self] in self?.pages.setZoom(1.2) },
            DeskButton(symbol: "magnifyingglass", name: "Suchen") { [weak self] in self?.toggleSearch() },
            DeskButton(symbol: "square.and.arrow.down", name: "Sichern") { [weak self] in self?.save() },
        ])
        status.font = Theme.font(12); status.textColor = Theme.dim; status.textAlignment = .right
        for v in [pages, bar] { addSubview(v) }
        for v in [tools!, search, status] { bar.addSubview(v) }
        search.isHidden = true
        search.onSubmit = { [weak self] in self?.findNext(1) }
        search.onFocusRequest = { [weak self] in self?.focus(search: true) }
        choose(.select, quiet: true)
        url = p["path"].flatMap(FileStore.resolve)
        let hasDraft = FileStore.fm.fileExists(atPath: draftURL.path)
        if let from = hasDraft ? draftURL : url { load(from) }
        if hasDraft, document != nil { isDirty = true }
        refresh()
    }
    required init?(coder: NSCoder) { fatalError() }

    var document: PDFDocument? { pages.document }
    private var draftURL: URL { FileStore.drafts.appendingPathComponent(draftName) }
    private func load(_ u: URL) {
        if let url { stamp = FileStore.modified(url) }
        guard let d = (try? Data(contentsOf: u, options: .mappedIfSafe)).flatMap(PDFDocument.init(data:)) else {
            DispatchQueue.main.async { [weak self] in self?.desktop?.ask("„\(u.lastPathComponent)“ lässt sich nicht öffnen", "Die Datei ist kein lesbares PDF.", buttons: ["OK"]) { _, _ in } }
            return
        }
        wasEncrypted = d.isEncrypted
        if d.isLocked { DispatchQueue.main.async { [weak self] in self?.unlock(d, again: false) } } else { pages.document = d }
    }
    private func unlock(_ d: PDFDocument, again: Bool) {
        desktop?.ask(again ? "Das Passwort stimmt nicht" : "Dieses PDF ist geschützt", "Gib das Passwort des Dokuments ein.", field: "", secure: true, buttons: ["Abbrechen", "Öffnen"]) { [weak self] i, s in
            guard let self, i == 1 else { return }
            if d.unlock(withPassword: s) { self.pages.document = d; self.refresh() } else { self.unlock(d, again: true) }
        }
    }
    override var payload: [String: String] {
        writeDraft()
        var p = ["draft": draftName]
        if let url { p["path"] = FileStore.store(url) }
        return p
    }
    private var draftChanges = 0, changes = 0
    private func writeDraft() {
        guard isDirty else { try? FileStore.fm.removeItem(at: draftURL); return }
        guard draftChanges != changes, let document else { return }
        guard (url.flatMap { try? $0.resourceValues(forKeys: [.fileSizeKey]).fileSize } ?? 0) < 40_000_000 else {
            if !toldAboutSize { toldAboutSize = true; desktop?.say("Großes PDF: Bitte selbst sichern, einen Entwurf gibt es dafür nicht.") }
            return
        }
        if let d = document.dataRepresentation(), (try? d.write(to: draftURL, options: .atomic)) != nil { draftChanges = changes }
    }
    private func refresh() { title = (url?.lastPathComponent ?? "PDF") + (isDirty ? " (nicht gesichert)" : ""); scrolled() }
    func scrolled() {
        let n = document?.pageCount ?? 0
        let s = n == 0 ? "" : "Seite \(pages.currentPage + 1) von \(n)"
        if status.text != s { status.text = s }
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        let w = CGFloat(tools.arrangedSubviews.count) * 32
        bar.frame = CGRect(x: 0, y: 0, width: bounds.width, height: 36)
        tools.frame = CGRect(x: 8, y: 4, width: w, height: 28)
        // Im schmalen Fenster legt sich die Suche ueber die Werkzeuge
        let narrow = bounds.width < w + 200
        search.frame = narrow ? CGRect(x: 8, y: 4, width: bounds.width - 48, height: 28) : CGRect(x: w + 16, y: 4, width: min(220, bounds.width - w - 24), height: 28)
        tools.isHidden = narrow && isSearching
        status.frame = CGRect(x: bounds.width - 142, y: 0, width: 130, height: 36); status.isHidden = bounds.width < w + (isSearching ? 380 : 150)
        pages.frame = CGRect(x: 0, y: 36, width: bounds.width, height: bounds.height - 36)
    }
    override func focusChanged(_ f: Bool) { isFront = f; search.isActive = f && isSearchFocused; if !f { writeDraft() } }
    private func focus(search s: Bool) { isSearchFocused = s; search.isActive = s && isFront }
    func focusPages() { focus(search: false) }

    // MARK: Werkzeuge

    private func choose(_ t: PdfTool, quiet: Bool = false) {
        // Markierter Text wird sofort gelb, wie man es vom PC kennt
        if t == .highlight, let s = pages.selection { highlight(s); pages.selection = nil; return }
        pages.tool = t
        for (x, b) in toolButtons { b.isOn = x == t }
        colorButton?.tintColor = color
        if quiet { return }
        switch t {
        case .text: desktop?.say("Klicke auf die Stelle für den Text.")
        case .sign: if Signature.load() == nil { sign() } else { desktop?.say("Klicke auf die Stelle für die Unterschrift.") }
        default: break
        }
    }
    private func chooseColor() {
        desktop?.showMenu(Self.colors.map { n, c in MenuItem(title: n, isOn: color == UIColor(rgb: c)) { [weak self] in self?.color = UIColor(rgb: c) } }, below: colorButton)
    }
    /// Gezeichnet wird mit dem Finger auf dem iPhone, auch wenn das Dokument auf dem Monitor liegt.
    private func sign() {
        Desk.shared.askSignature { [weak self] s in
            guard let self else { return }
            guard let s else { self.choose(.select); return }
            s.save(); self.choose(.sign)
        }
    }
    static func isMovable(_ a: PDFAnnotation) -> Bool { ["FreeText", "Ink", "Stamp"].contains(kind(a)) }
    /// Markierungen zaehlen nicht dazu, sonst liesse sich ihr Text nicht mehr auswaehlen.
    static func reacts(_ a: PDFAnnotation) -> Bool { isMovable(a) || ["Link", "Widget"].contains(kind(a)) }
    private static func kind(_ a: PDFAnnotation) -> String { (a.type ?? "").replacingOccurrences(of: "/", with: "") }

    /// Einziger Weg fuer Aenderungen, damit Rueckgaengig, Entwurf und Titel immer stimmen.
    func change(_ page: PDFPage?, undo: @escaping () -> Void, redo: @escaping () -> Void) {
        redo(); undos.append(Step(page: page, undo: undo, redo: redo)); redos = []; touched(page)
    }
    private func touched(_ page: PDFPage?) {
        changes += 1; isDirty = true; desktop?.unsay()
        if let page { pages.refresh(page) } else { pages.selection = nil; clearHits(); pages.relayout() }
        draftTimer?.invalidate()
        draftTimer = Timer.scheduledTimer(withTimeInterval: 3, repeats: false) { [weak self] _ in self?.writeDraft() }
    }
    private func undo() { guard let s = undos.popLast() else { return }; pages.picked = nil; s.undo(); redos.append(s); touched(s.page) }
    private func redo() { guard let s = redos.popLast() else { return }; pages.picked = nil; s.redo(); undos.append(s); touched(s.page) }
    private func add(_ n: [(PDFPage, PDFAnnotation)]) {
        guard let first = n.first?.0 else { return }
        let one = n.allSatisfy { $0.0 === first }
        change(one ? first : nil, undo: { n.forEach { $0.0.removeAnnotation($0.1) } }, redo: { n.forEach { $0.0.addAnnotation($0.1) } })
    }
    func highlight(_ s: PDFSelection) {
        add(s.selectionsByLine().flatMap { l in l.pages.map { p in
            let a = PDFAnnotation(bounds: l.bounds(for: p), forType: .highlight, withProperties: nil); a.color = UIColor.systemYellow.withAlphaComponent(0.5)
            return (p, a)
        } })
    }
    func askText(on p: PDFPage, at q: CGPoint, editing old: PDFAnnotation? = nil) {
        desktop?.ask(old == nil ? "Text einfügen" : "Text ändern", field: old?.contents ?? "", buttons: ["Abbrechen", old == nil ? "Einfügen" : "Ändern"]) { [weak self] i, s in
            guard let self, i == 1, !s.isEmpty else { return }
            if let old {
                let was = old.contents, size = old.bounds
                let now = CGRect(x: size.minX, y: size.minY, width: Self.width(s, old.font ?? .systemFont(ofSize: self.fontSize)), height: size.height)
                self.change(p, undo: { old.contents = was; old.bounds = size }, redo: { old.contents = s; old.bounds = now })
                return
            }
            let f = UIFont(name: "Helvetica", size: self.fontSize) ?? .systemFont(ofSize: self.fontSize), h = ceil(f.lineHeight) + 4
            let a = PDFAnnotation(bounds: CGRect(x: q.x, y: q.y - h / 2, width: Self.width(s, f), height: h), forType: .freeText, withProperties: nil)
            a.font = f; a.fontColor = self.color; a.color = .clear; a.contents = s
            self.add([(p, a)])
        }
    }
    private static func width(_ s: String, _ f: UIFont) -> CGFloat { ceil((s as NSString).size(withAttributes: [.font: f]).width) + 10 }
    /// Striche in Seitenkoordinaten
    func addInk(_ strokes: [[CGPoint]], on p: PDFPage, width: CGFloat) {
        let all = strokes.flatMap { $0 }
        guard let first = all.first else { return }
        let box = all.reduce(CGRect(origin: first, size: .zero)) { $0.union(CGRect(origin: $1, size: .zero)) }.insetBy(dx: -width * 2, dy: -width * 2)
        let a = PDFAnnotation(bounds: box, forType: .ink, withProperties: nil), b = PDFBorder()
        b.lineWidth = width; a.border = b; a.color = color
        for s in strokes {
            let path = UIBezierPath(), q = s.map { CGPoint(x: $0.x - box.minX, y: $0.y - box.minY) }
            path.move(to: q[0]); if q.count == 1 { path.addLine(to: CGPoint(x: q[0].x + 0.1, y: q[0].y)) } else { q.dropFirst().forEach(path.addLine) }
            a.add(path)
        }
        add([(p, a)])
    }
    func placeSignature(on p: PDFPage, at q: CGPoint) {
        guard let s = Signature.load() else { sign(); return }
        // Aufrecht fuer den Betrachter, auch wenn die Seite gedreht ist
        let m = PageMap(box: p.bounds(for: .cropBox), rotation: p.rotation, scale: 1), c = m.toView(q), w: CGFloat = 150, h = w * s.ratio
        addInk(s.strokes.map { $0.map { m.toPage(CGPoint(x: c.x - w / 2 + $0.x * w, y: c.y - h / 2 + $0.y * h)) } }, on: p, width: 1.6)
        choose(.select); pages.picked = p.annotations.last.map { (p, $0) }
    }
    /// Klick auf etwas in der Seite: Link, Formularfeld oder eigener Text.
    func tapped(_ p: PDFPage, _ a: PDFAnnotation) {
        switch Self.kind(a) {
        case "Link":
            if let u = a.url ?? (a.action as? PDFActionURL)?.url { desktop?.browse(u.absoluteString) }
            else if let d = a.destination ?? (a.action as? PDFActionGoTo)?.destination, let to = d.page, let i = document?.index(for: to) { pages.show(page: i) }
        case "Widget": fill(p, a)
        case "FreeText": if pages.picked?.note === a, lastTapped === a { askText(on: p, at: .zero, editing: a) }; lastTapped = a
        default: break
        }
    }
    private weak var lastTapped: PDFAnnotation?
    private func fill(_ p: PDFPage, _ a: PDFAnnotation) {
        guard !a.isReadOnly else { return }
        func set(_ s: String) { let was = a.widgetStringValue; change(p, undo: { a.widgetStringValue = was }, redo: { a.widgetStringValue = s }) }
        switch a.widgetFieldType {
        case .text: desktop?.ask("Feld ausfüllen", a.fieldName ?? "", field: a.widgetStringValue ?? "", buttons: ["Abbrechen", "Übernehmen"]) { i, s in if i == 1 { set(s) } }
        case .choice: desktop?.showMenu((a.choices ?? []).map { c in MenuItem(title: c, isOn: c == a.widgetStringValue) { set(c) } }, at: desktop!.pointer)
        case .button:
            guard a.widgetControlType != .pushButtonControl else { return }
            let group = a.widgetControlType == .radioButtonControl ? p.annotations.filter { $0.fieldName == a.fieldName && $0.widgetFieldType == .button } : [a]
            let was = group.map(\.buttonWidgetState), on = a.buttonWidgetState != .onState || a.widgetControlType == .radioButtonControl
            change(p, undo: { for (g, s) in zip(group, was) { g.buttonWidgetState = s } }, redo: { for g in group { g.buttonWidgetState = g === a && on ? .onState : .offState } })
        case .signature: choose(.sign)
        default: break
        }
    }
    private func removePicked() {
        guard let (p, a) = pages.picked else { return }
        pages.picked = nil
        change(p, undo: { p.addAnnotation(a) }, redo: { p.removeAnnotation(a) })
    }

    // MARK: Seiten

    private func rotate(_ by: Int) {
        guard let p = document?.page(at: pages.currentPage) else { return }
        change(nil, undo: { p.rotation -= by }, redo: { p.rotation += by })
    }
    private func removePage() {
        guard let d = document, d.pageCount > 1, let p = d.page(at: pages.currentPage) else { desktop?.say("Die letzte Seite bleibt."); return }
        let i = pages.currentPage
        change(nil, undo: { d.insert(p, at: i) }, redo: { d.removePage(at: i) })
    }
    private func movePage(_ by: Int) {
        let i = pages.currentPage, j = i + by
        guard let d = document, j >= 0, j < d.pageCount else { return }
        change(nil, undo: { d.exchangePage(at: i, withPageAt: j) }, redo: { d.exchangePage(at: i, withPageAt: j) }); pages.show(page: j)
    }
    private func append() {
        (desktop?.open(.files, payload: ["pick": "many"]) as? FilesContent)?.onPick = { [weak self] urls in
            guard let self, let d = self.document else { return }
            var new: [PDFPage] = [], bad = 0
            for u in urls {
                if let x = PDFDocument(url: u), !x.isLocked { new += (0..<x.pageCount).compactMap { x.page(at: $0)?.copy() as? PDFPage } }
                else if let i = UIImage(contentsOfFile: u.path), let p = PDFPage(image: i) { new.append(p) } else { bad += 1 }
            }
            if bad > 0 { self.desktop?.say(bad == 1 ? "Eine Datei ist weder PDF noch Bild." : "\(bad) Dateien sind weder PDF noch Bild.") }
            guard !new.isEmpty else { return }
            let at = d.pageCount
            self.change(nil, undo: { for i in new.indices.reversed() { d.removePage(at: at + i) } }, redo: { for (i, p) in new.enumerated() { d.insert(p, at: at + i) } })
            self.pages.show(page: at)
        }
    }

    // MARK: Suchen

    private func toggleSearch() {
        isSearching.toggle(); search.isHidden = !isSearching; focus(search: isSearching)
        if isSearching { search.selectAll() } else { clearHits() }
        setNeedsLayout()
    }
    private func clearHits() { hits = []; hit = -1; searched = ""; pages.found = [] }
    private func findNext(_ by: Int) {
        let s = search.text
        guard !s.isEmpty, let document else { return }
        if s != searched {
            hits = document.findString(s, withOptions: [.caseInsensitive, .diacriticInsensitive]); searched = s; pages.found = hits
            // Weiter ab der sichtbaren Seite
            let here = pages.currentPage; hit = (hits.firstIndex { $0.pages.first.map { document.index(for: $0) >= here } ?? false } ?? 0) - 1
            if by < 0 { hit += 1 }
        }
        guard !hits.isEmpty else { desktop?.say("„\(s)“ kommt nicht vor."); return }
        hit = (hit + by + hits.count) % hits.count
        pages.selection = hits[hit]; pages.show(hits[hit])
    }

    // MARK: Sichern

    private func save(as new: Bool = false, then: (() -> Void)? = nil) {
        guard document != nil else { return }
        guard let url, !new else {
            let name = url.map { $0.deletingPathExtension().lastPathComponent } ?? "Dokument"
            desktop?.ask("PDF sichern", "Es landet unter „Dateien“ in „Dokumente“.", field: name + ".pdf", buttons: ["Abbrechen", "Sichern"]) { [weak self] i, s in
                guard i == 1 else { return }
                var n = FileNames.sanitize(s); if (n as NSString).pathExtension.lowercased() != "pdf" { n += ".pdf" }
                self?.write(FileStore.free(n, in: FileStore.documents), then)
            }
            return
        }
        guard isDirty else { then?(); return }
        let copy = FileStore.free(url.lastPathComponent, in: url.deletingLastPathComponent())
        func ask(_ t: String, _ m: String) { desktop?.ask(t, m, buttons: ["Abbrechen", "Ersetzen", "Kopie sichern"]) { [weak self] i, _ in if i == 1 { self?.write(url, then) } else if i == 2 { self?.write(copy, then) } } }
        if let now = FileStore.modified(url), let stamp, abs(now.timeIntervalSince(stamp)) > 0.01 { ask("Datei wurde inzwischen geändert", "„\(url.lastPathComponent)“ hat auf dem iPhone einen neueren Stand.") }
        else if wasEncrypted { ask("Der Passwortschutz geht verloren", "VibeDesk sichert das PDF ohne Passwort.") }
        else { write(url, then) }
    }
    private func write(_ u: URL, _ then: (() -> Void)?) {
        do {
            guard let d = document?.dataRepresentation() else { throw FileStore.Problem("Das PDF ließ sich nicht erstellen.") }
            try d.write(to: u, options: .atomic)
            url = u; stamp = FileStore.modified(u); isDirty = false; wasEncrypted = false; writeDraft(); refresh()
            FileStore.changed(); then?()
        } catch { desktop?.ask("Sichern fehlgeschlagen", error.localizedDescription, buttons: ["OK"]) { _, _ in } }
    }
    override func close(_ done: @escaping () -> Void) {
        guard isDirty else { done(); return }
        desktop?.ask("Änderungen sichern?", "„\(url?.lastPathComponent ?? "PDF")“ ist noch nicht gesichert.", buttons: ["Abbrechen", "Verwerfen", "Sichern"]) { [weak self] i, _ in
            if i == 1 { self?.isDirty = false; done() } else if i == 2 { self?.save(then: done) }
        }
    }
    override func closed() { draftTimer?.invalidate(); isDirty = false; try? FileStore.fm.removeItem(at: draftURL) }
    private func printOut() { if let d = document?.dataRepresentation() { Desk.shared.printOut(d, name: url?.lastPathComponent ?? "PDF") } }

    // MARK: Menues und Tasten

    override var menus: [(title: String, items: [MenuItem])] {
        let has = document != nil
        let file: [MenuItem] = [
            MenuItem(title: "Sichern", shortcut: "⌘S", isEnabled: isDirty) { [weak self] in self?.save() },
            MenuItem(title: "Sichern unter …", shortcut: "⇧⌘S", isEnabled: has) { [weak self] in self?.save(as: true) },
            MenuItem(title: "Drucken …", shortcut: "⌘P", isEnabled: has) { [weak self] in self?.printOut() },
            MenuItem(title: "An iPhone-App senden …", isEnabled: url != nil && !isDirty) { [weak self] in if let u = self?.url { Desk.shared.share([u]) } },
        ]
        let edit: [MenuItem] = [
            MenuItem(title: "Rückgängig", shortcut: "⌘Z", isEnabled: !undos.isEmpty) { [weak self] in self?.undo() },
            MenuItem(title: "Wiederholen", shortcut: "⇧⌘Z", isEnabled: !redos.isEmpty) { [weak self] in self?.redo() }, .separator,
            MenuItem(title: "Kopieren", shortcut: "⌘C", isEnabled: pages.selection != nil) { [weak self] in self?.copy(cut: false) },
            MenuItem(title: "Anmerkung löschen", shortcut: "⌫", isEnabled: pages.picked != nil) { [weak self] in self?.removePicked() },
            MenuItem(title: "Suchen", shortcut: "⌘F", isEnabled: has) { [weak self] in self?.toggleSearch() }, .separator,
            MenuItem(title: "Unterschrift neu zeichnen …") { [weak self] in self?.sign() },
            MenuItem(title: "Unterschrift löschen", isEnabled: Signature.load() != nil) { [weak self] in Signature.remove(); self?.desktop?.say("Die gespeicherte Unterschrift ist gelöscht.") },
        ]
        let sizes: [MenuItem] = [9, 12, 16, 24].map { n in MenuItem(title: "Textgröße \(n)", isOn: Int(fontSize) == n) { [weak self] in self?.fontSize = CGFloat(n) } }
        let page: [MenuItem] = [
            MenuItem(title: "Nach rechts drehen", isEnabled: has) { [weak self] in self?.rotate(90) },
            MenuItem(title: "Nach links drehen", isEnabled: has) { [weak self] in self?.rotate(-90) },
            MenuItem(title: "Nach vorn schieben", isEnabled: has) { [weak self] in self?.movePage(-1) },
            MenuItem(title: "Nach hinten schieben", isEnabled: has) { [weak self] in self?.movePage(1) },
            MenuItem(title: "Seite löschen", isEnabled: has) { [weak self] in self?.removePage() }, .separator,
            MenuItem(title: "PDF oder Bilder anhängen …", isEnabled: has) { [weak self] in self?.append() },
        ]
        let view: [MenuItem] = [
            MenuItem(title: "Größer", shortcut: "⌘+") { [weak self] in self?.pages.setZoom(1.2) },
            MenuItem(title: "Kleiner", shortcut: "⌘-") { [weak self] in self?.pages.setZoom(1 / 1.2) },
            MenuItem(title: "An Breite anpassen", shortcut: "⌘0") { [weak self] in self?.pages.setZoom(0) }, .separator,
        ]
        return [("Datei", file), ("Bearbeiten", edit), ("Seite", page), ("Ansicht", view + sizes)]
    }
    func showMenu(at q: CGPoint) {
        guard let desktop else { return }
        var m = [MenuItem(title: "Kopieren", isEnabled: pages.selection != nil) { [weak self] in self?.copy(cut: false) },
                 MenuItem(title: "Markieren", isEnabled: pages.selection != nil) { [weak self] in self?.choose(.highlight) }]
        if let l = pages.locate(q) {
            m += [MenuItem(title: "Text hier einfügen …") { [weak self] in self?.askText(on: l.page, at: l.point) }, MenuItem(title: "Hier unterschreiben") { [weak self] in self?.placeSignature(on: l.page, at: l.point) }]
            if let a = l.page.annotations.last(where: { !["Link", "Widget"].contains(Self.kind($0)) && $0.bounds.contains(l.point) }) { m += [.separator, MenuItem(title: "Anmerkung löschen") { [weak self] in self?.pages.picked = (l.page, a); self?.removePicked() }] }
        }
        desktop.showMenu(m, at: desktop.pointer)
    }
    override func key(_ k: KeyStroke) -> Bool {
        if k.isShortcut("s") { save(); return true }
        if k.isShortcut("s", shift: true) { save(as: true); return true }
        if k.isShortcut("p") { printOut(); return true }
        if k.isShortcut("f") { toggleSearch(); return true }
        if k.isShortcut("g") { findNext(1); return true }
        if k.isShortcut("g", shift: true) { findNext(-1); return true }
        if k.key == "Escape" {
            if isSearching { toggleSearch(); return true }
            if pages.tool != .select || pages.picked != nil || pages.selection != nil { choose(.select, quiet: true); pages.selection = nil; return true }
            return false
        }
        if isSearchFocused { return search.key(k) }
        if k.isShortcut("z") { undo(); return true }
        if k.isShortcut("z", shift: true) || k.isShortcut("y") { redo(); return true }
        if k.isCommand, ["+", "-", "0"].contains(k.key) { pages.setZoom(k.key == "+" ? 1.2 : k.key == "-" ? 1 / 1.2 : 0); return true }
        let h = pages.bounds.height * 0.9, all = pages.contentSize.height
        switch k.key {
        case "Backspace", "Delete": removePicked()
        case "ArrowDown": pages.scrollBy(CGPoint(x: 0, y: 60))
        case "ArrowUp": pages.scrollBy(CGPoint(x: 0, y: -60))
        case "ArrowRight": pages.scrollBy(CGPoint(x: 60, y: 0))
        case "ArrowLeft": pages.scrollBy(CGPoint(x: -60, y: 0))
        case "PageDown": pages.scrollBy(CGPoint(x: 0, y: h))
        case "PageUp": pages.scrollBy(CGPoint(x: 0, y: -h))
        case "Home": pages.scrollBy(CGPoint(x: 0, y: -all))
        case "End": pages.scrollBy(CGPoint(x: 0, y: all))
        default: return false
        }
        return true
    }
    override func text(_ s: String) { if isSearchFocused { search.insert(s) } else if s == " " { pages.scrollBy(CGPoint(x: 0, y: pages.bounds.height * 0.9)) } }
    override func copy(cut: Bool) { if let s = isSearchFocused ? search.copied() : pages.selection?.string { UIPasteboard.general.string = s } }
    override func paste() { if isSearchFocused, let s = UIPasteboard.general.string { search.insert(s, typing: false) } }

    #if DEBUG
    var view: PdfPages { pages }
    #endif
}

// MARK: Unterschrift

/// Striche von 0 bis 1 in der Breite, Hoehe im selben Massstab mal `ratio`. Bleibt nur auf diesem iPhone.
struct Signature: Codable {
    var strokes: [[CGPoint]], ratio: CGFloat
    private static var file: URL { FileStore.support.appendingPathComponent("Unterschrift.json") }

    init?(raw: [[CGPoint]]) {
        let all = raw.flatMap { $0 }
        guard let a = all.first, all.count > 3 else { return nil }
        let b = all.reduce(CGRect(origin: a, size: .zero)) { $0.union(CGRect(origin: $1, size: .zero)) }
        guard b.width > 10 else { return nil }
        let h = max(b.height, 1)
        ratio = h / b.width; strokes = raw.filter { !$0.isEmpty }.map { $0.map { CGPoint(x: ($0.x - b.minX) / b.width, y: ($0.y - b.minY) / h) } }
    }
    static func load() -> Signature? { (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode(Signature.self, from: $0) } }
    /// Verschluesselt, solange das iPhone gesperrt ist, und nicht im Backup.
    func save() {
        guard let d = try? JSONEncoder().encode(self), (try? d.write(to: Self.file, options: [.atomic, .completeFileProtection])) != nil else { return }
        var u = Self.file, v = URLResourceValues(); v.isExcludedFromBackup = true; try? u.setResourceValues(v)
    }
    static func remove() { try? FileStore.fm.removeItem(at: file) }
}

/// Flaeche auf dem iPhone, auf der mit dem Finger unterschrieben wird.
final class SignatureController: UIViewController {
    private final class Pad: UIView {
        var strokes: [[CGPoint]] = [] { didSet {
            setNeedsDisplay()
            // Breite je Strich in Prozent des Felds, daran erkennt der Beruehrungstest abgebrochene Striche
            accessibilityValue = strokes.map { (s: [CGPoint]) -> String in let x = s.map(\.x); return "\(Int(((x.max() ?? 0) - (x.min() ?? 0)) / max(1, bounds.width) * 100)) %" }.joined(separator: ", ")
        } }
        override func touchesBegan(_ t: Set<UITouch>, with e: UIEvent?) { if let p = t.first?.location(in: self) { strokes.append([p]) } }
        override func touchesMoved(_ t: Set<UITouch>, with e: UIEvent?) {
            guard let f = t.first, !strokes.isEmpty else { return }
            strokes[strokes.count - 1] += (e?.coalescedTouches(for: f) ?? [f]).map { $0.location(in: self) }
        }
        override func draw(_ r: CGRect) {
            UIColor(white: 0.8, alpha: 1).setFill(); UIRectFill(CGRect(x: 24, y: bounds.height * 0.7, width: bounds.width - 48, height: 1))
            UIColor(rgb: 0x1F4E9E).setStroke()
            for s in strokes { let b = UIBezierPath(); b.lineWidth = 3; b.lineCapStyle = .round; b.lineJoinStyle = .round; b.move(to: s[0]); s.dropFirst().forEach(b.addLine); b.stroke() }
        }
    }
    private let pad = Pad(), done: (Signature?) -> Void
    init(_ done: @escaping (Signature?) -> Void) { self.done = done; super.init(nibName: nil, bundle: nil)
        // Als Blatt bricht iOS die Striche ab: Die Wischgeste zum Schliessen nimmt dem Feld die Beruehrung weg
        modalPresentationStyle = .overFullScreen
    }
    required init?(coder: NSCoder) { fatalError() }
    override func viewDidLoad() {
        super.viewDidLoad()
        overrideUserInterfaceStyle = .light; view.backgroundColor = .white
        pad.backgroundColor = .white; pad.contentMode = .redraw; pad.isAccessibilityElement = true; pad.accessibilityIdentifier = "Unterschriftfeld"
        func b(_ t: String, _ a: @escaping () -> Void) -> UIButton { UIButton(configuration: .plain(), primaryAction: UIAction(title: t) { _ in a() }) }
        let row = UIStackView(arrangedSubviews: [
            b("Abbrechen") { [weak self] in self?.finish(nil) }, b("Leeren") { [weak self] in self?.pad.strokes = [] },
            b("Fertig") { [weak self] in guard let self, let s = Signature(raw: self.pad.strokes) else { return }; self.finish(s) },
        ])
        row.distribution = .equalSpacing
        for v in [pad, row] as [UIView] { v.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(v) }
        let g = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            row.topAnchor.constraint(equalTo: g.topAnchor, constant: 8), row.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 12), row.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -12),
            pad.topAnchor.constraint(equalTo: row.bottomAnchor, constant: 8), pad.leadingAnchor.constraint(equalTo: g.leadingAnchor), pad.trailingAnchor.constraint(equalTo: g.trailingAnchor), pad.bottomAnchor.constraint(equalTo: g.bottomAnchor),
        ])
    }
    private func finish(_ s: Signature?) { let d = done; dismiss(animated: true) { Desk.shared.phone?.takeKeyboard(); d(s) } }
}
