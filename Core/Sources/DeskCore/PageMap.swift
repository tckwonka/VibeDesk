// VibeDesk, Apache-2.0.
import Foundation

/// Rechnet zwischen einer PDF-Seite (Ursprung unten links, eventuell gedreht) und ihrem Bild (Ursprung oben links) um.
struct PageMap {
    var box: CGRect
    /// 0, 90, 180 oder 270 Grad im Uhrzeigersinn
    var rotation: Int
    var scale: CGFloat

    init(box: CGRect, rotation: Int, scale: CGFloat) { self.box = box; self.rotation = ((rotation % 360) + 360) % 360; self.scale = scale }

    var size: CGSize { rotation % 180 == 0 ? CGSize(width: box.width * scale, height: box.height * scale) : CGSize(width: box.height * scale, height: box.width * scale) }

    func toView(_ p: CGPoint) -> CGPoint {
        let x = p.x - box.minX, y = p.y - box.minY
        switch rotation {
        case 90: return CGPoint(x: y * scale, y: x * scale)
        case 180: return CGPoint(x: (box.width - x) * scale, y: y * scale)
        case 270: return CGPoint(x: (box.height - y) * scale, y: (box.width - x) * scale)
        default: return CGPoint(x: x * scale, y: (box.height - y) * scale)
        }
    }
    func toPage(_ v: CGPoint) -> CGPoint {
        let a = v.x / scale, b = v.y / scale
        var p: CGPoint
        switch rotation {
        case 90: p = CGPoint(x: b, y: a)
        case 180: p = CGPoint(x: box.width - a, y: b)
        case 270: p = CGPoint(x: box.width - b, y: box.height - a)
        default: p = CGPoint(x: a, y: box.height - b)
        }
        p.x += box.minX; p.y += box.minY
        return p
    }
    func toView(_ r: CGRect) -> CGRect { Self.span(toView(CGPoint(x: r.minX, y: r.minY)), toView(CGPoint(x: r.maxX, y: r.maxY))) }
    func toPage(_ r: CGRect) -> CGRect { Self.span(toPage(CGPoint(x: r.minX, y: r.minY)), toPage(CGPoint(x: r.maxX, y: r.maxY))) }
    private static func span(_ a: CGPoint, _ b: CGPoint) -> CGRect { CGRect(x: min(a.x, b.x), y: min(a.y, b.y), width: abs(a.x - b.x), height: abs(a.y - b.y)) }
}
