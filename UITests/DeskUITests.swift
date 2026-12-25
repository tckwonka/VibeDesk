import XCTest

/// Echte Beruehrungen und die echte Bildschirmtastatur, ohne Monitor. Alles andere prueft der Selbsttest in der App.
final class DeskUITests: XCTestCase {
    func testTouchAndKeyboard() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(de)", "-AppleLocale", "de_DE"]
        app.launch()
        let editor = app.descendants(matching: .any)["Texte"].firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 20))
        editor.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        let text = app.textViews["Text"].firstMatch
        XCTAssertTrue(text.waitForExistence(timeout: 10))
        app.buttons["Tastatur"].tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 10))
        app.textViews["Tasten"].typeText("Hallo Welt")
        shot("getippt")
        XCTAssertEqual(text.value as? String, "Hallo Welt")
        app.keyboards.keys["a"].firstMatch.tap()
        app.typeText(XCUIKeyboardKey.delete.rawValue + XCUIKeyboardKey.delete.rawValue)
        XCTAssertEqual((text.value as? String)?.hasPrefix("Hallo Wel"), true)
        XCUIDevice.shared.press(.home); sleep(2); app.activate(); sleep(2)
        XCTAssertEqual((text.value as? String)?.hasPrefix("Hallo Wel"), true, "Text nach App-Wechsel weg")
        shot("zurueck")
    }
    func testSignWithFinger() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(de)", "-AppleLocale", "de_DE", "-probe-pdf", "YES"]
        app.launch()
        func tap(_ e: XCUIElement) { e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        let sign = app.descendants(matching: .any)["Unterschreiben"].firstMatch
        XCTAssertTrue(sign.waitForExistence(timeout: 20)); sleep(1); tap(sign)
        let pad = app.descendants(matching: .any)["Unterschriftfeld"].firstMatch
        XCTAssertTrue(pad.waitForExistence(timeout: 10)); sleep(1)
        func at(_ x: Double, _ y: Double) -> XCUICoordinate { pad.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }
        at(0.2, 0.5).press(forDuration: 0.1, thenDragTo: at(0.7, 0.4)); at(0.3, 0.4).press(forDuration: 0.1, thenDragTo: at(0.6, 0.6))
        shot("unterschrift")
        // Gezogen wurden 50 und 30 Prozent der Breite. Bricht iOS die Beruehrung ab, bleiben nur kurze Anfaenge
        let widths = (pad.value as? String ?? "").components(separatedBy: ", ").compactMap { Int($0.replacingOccurrences(of: " %", with: "")) }
        XCTAssertEqual(widths.count, 2, "Striche: \(widths)")
        XCTAssertGreaterThanOrEqual(widths.first ?? 0, 44, "Erster Strich abgebrochen: \(widths)"); XCTAssertGreaterThanOrEqual(widths.last ?? 0, 25, "Zweiter Strich abgebrochen: \(widths)")
        app.buttons["Fertig"].tap(); sleep(2)
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4)).tap(); sleep(1)
        shot("unterschrieben")
        let changed = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'nicht gesichert'")).firstMatch
        XCTAssertTrue(changed.waitForExistence(timeout: 5), "Unterschrift nicht eingesetzt")
    }
    private func shot(_ n: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = n; a.lifetime = .keepAlways; add(a)
    }
}
