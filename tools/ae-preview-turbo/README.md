# Preview Turbo (After Effects)

A dockable panel that makes heavy comps preview faster in one click, and puts everything back with a second click. It's built for the FoodVerse 3D food icons, but it works on any AE project.

## Install

1. Copy `PreviewTurbo.jsx` into AE's `Scripts/ScriptUI Panels/` folder.
2. Restart AE and open **Window → PreviewTurbo.jsx**, then dock it.
3. Turn on **Preferences → Scripting & Expressions → Allow Scripts to Write Files and Access Network**. The proxy button needs this.

## What it does

| Button | Effect |
|---|---|
| **Turbo ON** | On the active comp, and on nested precomps if you tick that option: lowers preview resolution, sets layers to Draft quality, turns off motion blur and frame blending, turns off heavy effects (blurs, glows, Particular, Element, noise, displacement and so on) or all effects, switches the viewer to Fast Draft, and can shrink the work area to a few seconds around the playhead. |
| **Restore** | Undoes every Turbo change in every comp. The original settings are saved in each comp's Comment field, so Restore still works after you save and reopen the project. |
| **Proxy selected precomps** | Renders the selected precomp layers once to lossless files with alpha, then uses those files as proxies. AE then plays the files instead of recalculating the precomps, which makes the biggest difference on very complex comps. |
| **Use / Bypass proxies** | Switches every proxy on or off without deleting it. |
| **Purge caches** | Clears AE's RAM and disk caches when previews get stuck or show stale frames. |

Typical loop: proxy the finished heavy parts, run Turbo ON while you animate, then Restore before the final render.

## Settings a script can't change (set these once)

- **Preferences → Memory & Performance:** give AE as much RAM as you can, and turn on Multi-Frame Rendering (AE 2022+).
- **Preferences → Media & Disk Cache:** put the disk cache on a fast SSD, not the system drive, and give it 50 GB or more.
- **Preferences → Display / Previews:** turn on *Cache frames when idle* so AE renders ahead while you're thinking.
- **Project Settings → Video Rendering and Effects:** use *Mercury GPU Acceleration*.
- **Preview panel:** set *Skip* to 1 for quick checks of timing.
- Check the **Region of Interest** button in the viewer when you only need to see one icon.
