// Options screen for the web port (the mod uses Codename Engine's built-in one, which doesn't exist here).
// Runs through the same script system as the mod's own menus.
import flixel.text.FlxText.FlxTextAlign;
import flixel.text.FlxTextBorderStyle;

var items:Array<Dynamic> = [
    {label: "Downscroll", key: "down", type: "bool", desc: "Notes come from the top and go down."},
    {label: "Botplay", key: "bot", type: "bool", desc: "The game plays the notes for you. Scores aren't saved."},
    {label: "No fail", key: "nofail", type: "bool", desc: "You can't lose a song when your health runs out."},
    {label: "Low quality (Chromebook)", key: "lowq", type: "bool", desc: "For slow computers: half resolution, smaller images, 30 FPS, no shader effects or note splashes."},
    {label: "High quality images", key: "hq", type: "bool", desc: "Sharper sprites. Turn off if the game runs slow."},
    {label: "Volume", key: "vol", type: "percent", desc: "Volume of music, voices, sounds and videos."},
    {label: "Note offset", key: "offset", type: "ms", desc: "Move the notes earlier or later if they feel off. Left/right to change."},
    {label: "Note keys", key: "keys", type: "keys", desc: "Enter, then press your keys for left, down, up and right. Arrow keys always work too."},
    {label: "Reset keys", key: "", type: "resetkeys", desc: "Go back to the default keys: D F J K, A S W L and the arrows."},
    {label: "Song list (all songs)", key: "", type: "action", desc: "Every song in one list, with no unlocks needed."},
];
var texts:Array<FlxText> = [];
var cur:Int = 0;
var desc:FlxText;
var holdTime:Float = 0;
var leaving:Bool = false;
var selectedColor = FlxColor.fromRGB(200, 0, 200);
var bindLane:Int = -1;
var laneNames:Array<String> = ["LEFT", "DOWN", "UP", "RIGHT"];

function create() {
    var bg = new FlxSprite();
    bg.loadGraphic(Paths.image('title-bg'));
    bg.scale.set(0.65, 0.65);
    bg.updateHitbox();
    bg.alpha = 0.45;
    add(bg);

    var vignette = new FlxSprite();
    vignette.loadGraphic(Paths.image('vignette'));
    add(vignette);

    var title = new FlxText(0, 40, FlxG.width, "Optiones", 64);
    title.setFormat(Paths.font("KrabbyPatty.otf"), 64, 0xFFFFFFFF, FlxTextAlign.CENTER, FlxTextBorderStyle.OUTLINE, 0xFF170E41);
    title.borderSize = 3;
    add(title);

    for (i in 0...items.length) {
        var t = new FlxText(140, 150 + i * 52, FlxG.width - 280, "", 34);
        t.setFormat(Paths.font("KrabbyPatty.otf"), 34, 0xFFFFFFFF, FlxTextAlign.LEFT, FlxTextBorderStyle.OUTLINE, 0xFF170E41);
        t.borderSize = 2;
        add(t);
        texts.push(t);
    }

    desc = new FlxText(100, FlxG.height - 95, FlxG.width - 200, "", 24);
    desc.setFormat(Paths.font("KrabbyPatty.otf"), 24, 0xFFFFFFFF, FlxTextAlign.CENTER, FlxTextBorderStyle.SHADOW, 0xFF000000);
    desc.borderSize = 2;
    add(desc);

    var hint = new FlxText(0, FlxG.height - 45, FlxG.width, "Up/Down: pick   Enter or Left/Right: change   Esc: back", 18);
    hint.setFormat(Paths.font("KrabbyPatty.otf"), 18, 0xFFBBBBBB, FlxTextAlign.CENTER, FlxTextBorderStyle.SHADOW, 0xFF000000);
    add(hint);

    refresh();
}

function valueText(it:Dynamic):String {
    var v = WebOptions.get(it.key);
    switch (it.type) {
        case "bool": return v == true ? "ON" : "OFF";
        case "percent": return Std.int((v == null ? 1 : v) * 100 + 0.5) + "%";
        case "ms": return (v == null ? 0 : v) + " ms";
        case "keys":
            var out = "";
            for (l in 0...4) out += (l > 0 ? "  " : "") + (l == bindLane ? "_" : WebOptions.keyLabel(l));
            return out;
        default: return "";
    }
}

function refresh() {
    for (i in 0...items.length) {
        var it = items[i];
        var v = valueText(it);
        texts[i].text = (i == cur ? "> " : "   ") + it.label + (v != "" ? ":  " + v : "");
        texts[i].color = i == cur ? selectedColor : 0xFFFFFFFF;
    }
    desc.text = bindLane >= 0 ? "Press the key for " + laneNames[bindLane] + "   (Esc: stop)" : items[cur].desc;
}

function isButton(it:Dynamic):Bool {
    return it.type == "bool" || it.type == "action" || it.type == "keys" || it.type == "resetkeys";
}

function change(dir:Int) {
    var it = items[cur];
    var v = WebOptions.get(it.key);
    switch (it.type) {
        case "bool": WebOptions.set(it.key, v != true);
        case "percent":
            var n = Math.round(((v == null ? 1 : v) + dir * 0.1) * 10) / 10;
            WebOptions.set(it.key, Math.max(0, Math.min(1, n)));
        case "ms": WebOptions.set(it.key, (v == null ? 0 : v) + dir * 5);
        case "action":
            if (dir == 0) { leaving = true; WebOptions.openSongList(); }
            return;
        case "keys":
            if (dir == 0) { bindLane = 0; WebOptions.waitKey(0); }
        case "resetkeys":
            if (dir == 0) WebOptions.resetKeys();
    }
    FlxG.sound.play(Paths.sound('menu/scroll'));
    refresh();
}

function update(elapsed:Float) {
    if (leaving) return;
    if (bindLane >= 0) {
        // Waiting for keys: the web page catches the next key press.
        if (!WebOptions.waiting()) {
            if (WebOptions.cancelled) bindLane = -1;
            else { bindLane++; if (bindLane < 4) WebOptions.waitKey(bindLane); else bindLane = -1; }
            FlxG.sound.play(Paths.sound('menu/scroll'));
            refresh();
        }
        return;
    }
    if (controls.UP_P) { cur = (cur - 1 + items.length) % items.length; FlxG.sound.play(Paths.sound('menu/scroll')); refresh(); }
    if (controls.DOWN_P) { cur = (cur + 1) % items.length; FlxG.sound.play(Paths.sound('menu/scroll')); refresh(); }

    var it = items[cur];
    if (!isButton(it)) {
        if (controls.LEFT_P) { holdTime = 0; change(-1); }
        if (controls.RIGHT_P) { holdTime = 0; change(1); }
        if (controls.LEFT || controls.RIGHT) {
            holdTime += elapsed;
            if (holdTime > 0.4) { holdTime -= 0.05; change(controls.LEFT ? -1 : 1); }
        }
    } else if (controls.LEFT_P || controls.RIGHT_P) {
        if (it.type == "bool") change(1);
    }

    if (controls.ACCEPT) {
        if (isButton(it)) change(0);
    }

    if (FlxG.mouse.justPressed) {
        for (i in 0...texts.length) {
            if (FlxG.mouse.overlaps(texts[i])) {
                cur = i;
                if (isButton(items[i])) change(0); else refresh();
            }
        }
    }

    if (controls.BACK) {
        leaving = true;
        FlxG.sound.play(Paths.sound('menu/cancel'));
        if (!WebOptions.backToSong()) FlxG.switchState(new ModState("BHTitleState"));
    }
}
