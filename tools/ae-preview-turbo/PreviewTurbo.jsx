// FoodVerse Preview Turbo: a dockable After Effects panel that makes RAM
// previews of heavy comps play back faster, then puts everything back.
//
// Install: copy this file to
//   macOS:   /Applications/Adobe After Effects <ver>/Scripts/ScriptUI Panels/
//   Windows: C:\Program Files\Adobe\Adobe After Effects <ver>\Support Files\Scripts\ScriptUI Panels\
// Restart AE, then open Window > PreviewTurbo.jsx.
// Also turn on Preferences > Scripting & Expressions >
//   "Allow Scripts to Write Files and Access Network" (needed for proxies).
//
// Everything Turbo changes is recorded in the comp's Comment field, so
// Restore works even after you save, close and reopen the project.

#targetengine "foodversePreviewTurbo"

(function (thisObj) {
    var MARK_START = "[[FVTURBO|";
    var MARK_END = "]]";

    // Effects whose name or match name contains one of these are "heavy".
    var HEAVY = [
        "blur", "glow", "particular", "particle", "element", "optical flares",
        "saber", "turbulent", "fractal", "displace", "echo", "pixel motion",
        "timewarp", "mesh warp", "liquify", "shine", "starglow", "rays",
        "tc form", "plexus", "denoise", "lens", "bokeh", "stardust", "trapcode",
        "videocopilot", "red giant", "cc particle", "noise"
    ];

    // ---------- helpers ----------

    function activeComp() {
        var c = app.project.activeItem;
        return (c && c instanceof CompItem) ? c : null;
    }

    function isHeavy(effect) {
        var n = (effect.name + " " + effect.matchName).toLowerCase();
        for (var i = 0; i < HEAVY.length; i++) {
            if (n.indexOf(HEAVY[i]) !== -1) return true;
        }
        return false;
    }

    function qualityCode(q) {
        if (q === LayerQuality.DRAFT) return "D";
        if (q === LayerQuality.WIREFRAME) return "W";
        return "B";
    }

    function qualityFromCode(c) {
        if (c === "D") return LayerQuality.DRAFT;
        if (c === "W") return LayerQuality.WIREFRAME;
        return LayerQuality.BEST;
    }

    // Layer.id exists in AE 2022+; older versions fall back to the index.
    function layerKey(layer) {
        return (typeof layer.id === "number") ? ("i" + layer.id) : ("x" + layer.index);
    }

    function findLayer(comp, key) {
        if (key.charAt(0) === "x") {
            var idx = parseInt(key.substring(1), 10);
            return (idx >= 1 && idx <= comp.numLayers) ? comp.layer(idx) : null;
        }
        var id = parseInt(key.substring(1), 10);
        for (var i = 1; i <= comp.numLayers; i++) {
            if (comp.layer(i).id === id) return comp.layer(i);
        }
        return null;
    }

    function readState(comp) {
        var c = comp.comment || "";
        var s = c.indexOf(MARK_START);
        if (s === -1) return null;
        var e = c.indexOf(MARK_END, s);
        if (e === -1) return null;
        return c.substring(s + MARK_START.length, e);
    }

    function writeState(comp, body) {
        clearState(comp);
        var c = comp.comment || "";
        comp.comment = (c ? c + "\n" : "") + MARK_START + body + MARK_END;
    }

    function clearState(comp) {
        var c = comp.comment || "";
        var s = c.indexOf(MARK_START);
        if (s === -1) return;
        var e = c.indexOf(MARK_END, s);
        if (e === -1) e = c.length - MARK_END.length;
        comp.comment = (c.substring(0, s) + c.substring(e + MARK_END.length))
            .replace(/\s+$/, "");
    }

    // Runs fn on the layer with it unlocked, then relocks it.
    function withUnlocked(layer, fn) {
        var wasLocked = layer.locked;
        if (wasLocked) layer.locked = false;
        try { fn(); } finally { if (wasLocked) layer.locked = true; }
    }

    function collectComps(root, nested) {
        var out = [root];
        if (!nested) return out;
        var seen = {};
        seen[root.id] = true;
        for (var k = 0; k < out.length; k++) {
            var comp = out[k];
            for (var i = 1; i <= comp.numLayers; i++) {
                var src = comp.layer(i).source;
                if (src && src instanceof CompItem && !seen[src.id]) {
                    seen[src.id] = true;
                    out.push(src);
                }
            }
        }
        return out;
    }

    // ---------- turbo on ----------

    function turboComp(comp, opt, isRoot) {
        if (readState(comp) !== null) return 0; // already in turbo
        var parts = [];
        parts.push("res=" + comp.resolutionFactor[0] + "," + comp.resolutionFactor[1]);
        parts.push("mb=" + (comp.motionBlur ? 1 : 0));
        parts.push("fb=" + (comp.frameBlending ? 1 : 0));
        if (isRoot && opt.trim) {
            parts.push("wa=" + comp.workAreaStart + "," + comp.workAreaDuration);
        }

        if (isRoot) comp.resolutionFactor = [opt.res, opt.res];
        if (opt.noMB) comp.motionBlur = false;
        if (opt.noFB) comp.frameBlending = false;
        if (isRoot && opt.trim) {
            var half = opt.trimSecs / 2;
            var start = Math.max(0, comp.time - half);
            var dur = Math.min(opt.trimSecs, comp.duration - start);
            if (dur > comp.frameDuration) {
                comp.workAreaStart = start;
                comp.workAreaDuration = dur;
            }
        }

        var changed = 0;
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            if (!(layer instanceof AVLayer) && !(layer instanceof ShapeLayer) && !(layer instanceof TextLayer)) continue;

            var q = qualityCode(layer.quality);
            var mask = "";
            var fx = layer.property("ADBE Effect Parade");
            if (fx) {
                for (var e = 1; e <= fx.numProperties; e++) {
                    mask += fx.property(e).enabled ? "1" : "0";
                }
            }
            parts.push("L:" + layerKey(layer) + ":" + q + ":" + mask);

            withUnlocked(layer, function () {
                if (opt.draft && layer.quality === LayerQuality.BEST) {
                    layer.quality = LayerQuality.DRAFT;
                }
                if (fx && opt.fxMode > 0) {
                    for (var j = 1; j <= fx.numProperties; j++) {
                        var eff = fx.property(j);
                        if (eff.enabled && (opt.fxMode === 2 || isHeavy(eff))) {
                            eff.enabled = false;
                            changed++;
                        }
                    }
                }
            });
        }
        writeState(comp, parts.join("|"));
        return changed;
    }

    function turboOn(opt) {
        var root = activeComp();
        if (!root) { alert("Open a comp in the Timeline first."); return; }
        app.beginUndoGroup("Preview Turbo On");
        var comps = collectComps(root, opt.nested);
        var fxOff = 0;
        for (var i = 0; i < comps.length; i++) {
            fxOff += turboComp(comps[i], opt, i === 0);
        }
        if (opt.fastDraft) setFastDraft(true);
        app.endUndoGroup();
        status.text = "Turbo ON: " + comps.length + " comp(s), " + fxOff + " effect(s) off.";
    }

    // ---------- restore ----------

    function restoreComp(comp) {
        var body = readState(comp);
        if (body === null) return false;
        var parts = body.split("|");
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i];
            try {
                if (p.indexOf("res=") === 0) {
                    var r = p.substring(4).split(",");
                    comp.resolutionFactor = [parseInt(r[0], 10), parseInt(r[1], 10)];
                } else if (p.indexOf("mb=") === 0) {
                    comp.motionBlur = p.substring(3) === "1";
                } else if (p.indexOf("fb=") === 0) {
                    comp.frameBlending = p.substring(3) === "1";
                } else if (p.indexOf("wa=") === 0) {
                    var w = p.substring(3).split(",");
                    comp.workAreaStart = parseFloat(w[0]);
                    comp.workAreaDuration = parseFloat(w[1]);
                } else if (p.indexOf("L:") === 0) {
                    var f = p.split(":"); // L, key, quality, mask
                    var layer = findLayer(comp, f[1]);
                    if (!layer) continue; // deleted while in turbo
                    var mask = f[3] || "";
                    withUnlocked(layer, function () {
                        layer.quality = qualityFromCode(f[2]);
                        var fx = layer.property("ADBE Effect Parade");
                        if (fx) {
                            var n = Math.min(fx.numProperties, mask.length);
                            for (var e = 1; e <= n; e++) {
                                fx.property(e).enabled = mask.charAt(e - 1) === "1";
                            }
                        }
                    });
                }
            } catch (err) { /* one bad entry shouldn't block the rest */ }
        }
        clearState(comp);
        return true;
    }

    function turboOff() {
        app.beginUndoGroup("Preview Turbo Restore");
        var n = 0;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && restoreComp(it)) n++;
        }
        setFastDraft(false);
        app.endUndoGroup();
        status.text = n ? ("Restored " + n + " comp(s).") : "Nothing to restore.";
    }

    // ---------- viewer fast draft (AE 2022+) ----------

    var savedFastPreview = null;
    function setFastDraft(on) {
        try {
            var opts = app.activeViewer.views[0].options;
            if (on) {
                if (savedFastPreview === null) savedFastPreview = opts.fastPreview;
                opts.fastPreview = FastPreviewType.FP_FAST_DRAFT;
            } else if (savedFastPreview !== null) {
                opts.fastPreview = savedFastPreview;
                savedFastPreview = null;
            }
        } catch (e) { /* older AE or no viewer open */ }
    }

    // ---------- proxies for selected precomp layers ----------

    function proxySelected(useNow) {
        var comp = activeComp();
        if (!comp) { alert("Open a comp in the Timeline first."); return; }
        var sel = comp.selectedLayers;
        var targets = [];
        for (var i = 0; i < sel.length; i++) {
            if (sel[i].source instanceof CompItem) targets.push(sel[i].source);
        }
        if (!targets.length) {
            alert("Select one or more precomp layers. Their comps get rendered once\n" +
                  "to a lossless file and used as a proxy, so AE plays the file\n" +
                  "instead of recalculating every effect inside them.");
            return;
        }
        if (!app.project.file) { alert("Save the project first: proxies go next to it."); return; }
        var folder = new Folder(app.project.file.parent.fsName + "/PreviewTurbo_Proxies");
        if (!folder.exists) folder.create();

        // Proxies must be rendered at full look, so restore any turbo first.
        var hadTurbo = false;
        for (var t = 0; t < targets.length; t++) {
            if (readState(targets[t]) !== null) { hadTurbo = true; restoreComp(targets[t]); }
        }

        var rq = app.project.renderQueue;
        var queued = [];
        for (var q = 1; q <= rq.numItems; q++) {
            var item = rq.item(q);
            if (item.status === RQItemStatus.QUEUED) { item.render = false; queued.push(item); }
        }

        var added = [];
        for (var k = 0; k < targets.length; k++) {
            var rqi = rq.items.add(targets[k]);
            try { rqi.applyTemplate("Best Settings"); } catch (e1) {}
            var om = rqi.outputModule(1);
            try { om.applyTemplate("Lossless with Alpha"); } catch (e2) {}
            var safe = targets[k].name.replace(/[^A-Za-z0-9_\-]+/g, "_");
            om.file = new File(folder.fsName + "/" + safe + "_proxy");
            added.push({ rqi: rqi, comp: targets[k] });
        }

        status.text = "Rendering " + added.length + " proxy file(s)...";
        rq.render();

        var done = 0;
        for (var a = 0; a < added.length; a++) {
            var out = added[a].rqi.outputModule(1).file;
            if (added[a].rqi.status === RQItemStatus.DONE && out.exists) {
                added[a].comp.setProxy(out);
                added[a].comp.useProxy = useNow;
                done++;
            }
            try { added[a].rqi.remove(); } catch (e3) {}
        }
        for (var b = 0; b < queued.length; b++) { try { queued[b].render = true; } catch (e4) {} }
        status.text = "Proxied " + done + " of " + added.length + " precomp(s)." +
            (hadTurbo ? " Re-run Turbo ON if you want it back." : "");
    }

    function toggleProxies(on) {
        var n = 0;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.proxySource) { it.useProxy = on; n++; }
        }
        status.text = (on ? "Using " : "Bypassing ") + n + " proxy(ies).";
    }

    // ---------- UI ----------

    var win = (thisObj instanceof Panel) ? thisObj
        : new Window("palette", "Preview Turbo", undefined, { resizeable: true });
    win.orientation = "column";
    win.alignChildren = ["fill", "top"];
    win.spacing = 6;
    win.margins = 10;

    var gRes = win.add("group");
    gRes.add("statictext", undefined, "Resolution:");
    var ddRes = gRes.add("dropdownlist", undefined, ["Half", "Third", "Quarter"]);
    ddRes.selection = 0;

    var gFx = win.add("group");
    gFx.add("statictext", undefined, "Effects off:");
    var ddFx = gFx.add("dropdownlist", undefined, ["None", "Heavy only", "All"]);
    ddFx.selection = 1;

    var cbDraft = win.add("checkbox", undefined, "Layers to Draft quality");
    var cbMB = win.add("checkbox", undefined, "Motion blur off");
    var cbFB = win.add("checkbox", undefined, "Frame blending off");
    var cbNested = win.add("checkbox", undefined, "Include nested precomps");
    var cbFast = win.add("checkbox", undefined, "Viewer Fast Draft (AE 2022+)");
    cbDraft.value = cbMB.value = cbFB.value = cbNested.value = cbFast.value = true;

    var gTrim = win.add("group");
    var cbTrim = gTrim.add("checkbox", undefined, "Work area around playhead:");
    var etTrim = gTrim.add("edittext", undefined, "3");
    etTrim.characters = 3;
    gTrim.add("statictext", undefined, "s");

    var gBtn = win.add("group");
    gBtn.alignChildren = ["fill", "center"];
    var bOn = gBtn.add("button", undefined, "Turbo ON");
    var bOff = gBtn.add("button", undefined, "Restore");

    win.add("panel"); // divider

    var bProxy = win.add("button", undefined, "Proxy selected precomps");
    var gProxy = win.add("group");
    gProxy.alignChildren = ["fill", "center"];
    var bUseP = gProxy.add("button", undefined, "Use proxies");
    var bSkipP = gProxy.add("button", undefined, "Bypass proxies");
    var bPurge = win.add("button", undefined, "Purge caches");

    var status = win.add("statictext", undefined, "Ready.", { multiline: true });
    status.preferredSize.height = 34;

    bOn.onClick = function () {
        var secs = parseFloat(etTrim.text);
        turboOn({
            res: [2, 3, 4][ddRes.selection.index],
            fxMode: ddFx.selection.index,
            draft: cbDraft.value,
            noMB: cbMB.value,
            noFB: cbFB.value,
            nested: cbNested.value,
            fastDraft: cbFast.value,
            trim: cbTrim.value && secs > 0,
            trimSecs: secs > 0 ? secs : 3
        });
    };
    bOff.onClick = turboOff;
    bProxy.onClick = function () { proxySelected(true); };
    bUseP.onClick = function () { toggleProxies(true); };
    bSkipP.onClick = function () { toggleProxies(false); };
    bPurge.onClick = function () {
        app.purge(PurgeTarget.ALL_CACHES);
        status.text = "Caches purged.";
    };

    win.onResizing = win.onResize = function () { this.layout.resize(); };
    if (win instanceof Window) { win.center(); win.show(); }
    else { win.layout.layout(true); }
})(this);
