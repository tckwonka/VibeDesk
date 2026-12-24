#!/usr/bin/env python3
"""Prueft die IPA von VibeDesk: eine App, Geraeteplattform, arm64, Bundle-ID, Bruecke enthalten."""
import argparse, hashlib, json, os, plistlib, struct, zipfile


def macho(data):
    magic, cpu, _, ftype, ncmds = struct.unpack_from("<IiiII", data)
    assert magic == 0xFEEDFACF, "kein duennes 64-Bit-Mach-O"
    off, platform, signed = 32, None, False
    for _ in range(ncmds):
        cmd, size = struct.unpack_from("<II", data, off)
        if cmd == 0x32:
            platform = struct.unpack_from("<I", data, off + 8)[0]
        signed |= cmd == 0x1D
        off += size
    return {"cpu": cpu, "platform": platform, "signature_blob": signed}


p = argparse.ArgumentParser(); p.add_argument("ipa"); p.add_argument("--out"); a = p.parse_args()
z = zipfile.ZipFile(a.ipa)
assert z.testzip() is None, "ZIP beschaedigt"
assert {n.split("/")[1] for n in z.namelist() if n.count("/") > 1} == {"VibeDesk.app"}, "erwartet genau eine App"
root = "Payload/VibeDesk.app/"
info = plistlib.loads(z.read(root + "Info.plist"))
exe = macho(z.read(root + info["CFBundleExecutable"]))
assert info["CFBundleIdentifier"] == "io.github.vibeiosx.desk", info["CFBundleIdentifier"]
assert info["CFBundleSupportedPlatforms"] == ["iPhoneOS"] and exe["cpu"] == 0x0100000C and exe["platform"] == 2, f"falsche Plattform {exe}"
assert {root + n for n in ("bridge.js", "page.js", "office.js", "office.css", "writer.html", "writer.js", "docx.js", "sheet.html", "sheet.js", "formula.js", "charts.js", "xlsx.js")} <= set(z.namelist()), "Browser-Bruecke fehlt"
r = {"bundle_id": info["CFBundleIdentifier"], "version": info["CFBundleShortVersionString"], "min_ios": info["MinimumOSVersion"], "sdk": info.get("DTSDKName"), **exe,
     "sha256": hashlib.sha256(open(a.ipa, "rb").read()).hexdigest(), "size": os.path.getsize(a.ipa), "project_sha": os.environ.get("GITHUB_SHA"), "run_id": os.environ.get("GITHUB_RUN_ID")}
print(json.dumps(r, indent=2))
if a.out:
    json.dump(r, open(a.out, "w"), indent=2)
