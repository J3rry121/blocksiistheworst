import os, re, json, sys
SITE = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PACK = sys.argv[1] if len(sys.argv) > 1 else os.path.join(SITE, '..', 'Offline-HTML-Games-Pack', 'offline')
RAW = 'https://raw.githubusercontent.com/J3rry121/Offline-HTML-Games-Pack/master/offline/'

SPECIAL = {
 '1.12':'Minecraft 1.12 (Eaglercraft)','1.12_WASM':'Minecraft 1.12 WASM (Eaglercraft)','1.5':'Minecraft 1.5 (Eaglercraft)',
 '1.8':'Minecraft 1.8 (Eaglercraft)','1.8_WASM':'Minecraft 1.8 WASM (Eaglercraft)','Alpha_1.2.6':'Minecraft Alpha 1.2.6',
 'Beta_1.3':'Minecraft Beta 1.3','Indev':'Minecraft Indev','1v1.lol':'1v1.LOL','there-is-no-g':'There Is No Game',
 'sm-63':'Super Mario 63','sm-64':'Super Mario 64','fnaf':'FNAF','fnaf-sister-location':'FNAF Sister Location',
 'circloO':'CircloO','circloO-2':'CircloO 2','openTTD':'OpenTTD','9007199254740992':'9007199254740992',
 'crazy-cattle-3D':'Crazy Cattle 3D','death-run-3D':'Death Run 3D','3D-flight-simulator':'3D Flight Simulator',
 'baldis-basics':"Baldi's Basics",'picos-school':"Pico's School",'eugenes-life':"Eugene's Life",'worlds-hardest-game':"World's Hardest Game",
 'worlds-hardest-game-2':"World's Hardest Game 2",'worlds-hardest-game-3':"World's Hardest Game 3",'1':'Tab Game (1)',
}
UPPER = {'io':'.io','td':'TD','3d':'3D','fnaf':'FNAF','x3m':'X3M','ovo':'OvO','lol':'LOL','pro':'Pro'}
def title(slug):
    if slug in SPECIAL: return SPECIAL[slug]
    words = slug.replace('_',' ').split('-')
    out=[]
    for w in words:
        lw=w.lower()
        if lw=='papas': out.append("Papa's")
        elif lw=='io' and out: out[-1]+= '.io'
        elif lw in UPPER: out.append(UPPER[lw])
        else: out.append(w[:1].upper()+w[1:])
    return ' '.join(out)

CATS = [
 ('Music & FNF', r'funkin|fnf|sprunki|geometry-dash|space-waves|geometry-vibes'),
 ('Minecraft', r'minecraft|^1\.|alpha_|beta_|indev|craftmine|eagler'),
 ("Papa's & Sims", r'papas|bitlife|pou|monkey-mart|sandbox|melon|tiny-fishing|jacksmith|openttd|townscaper|sand-game|little-alchemy'),
 ('Horror', r'fnaf|granny|backrooms|baldi|bad-parenting'),
 ('Racing', r'moto|car|drift|racer|racing|road|rider|kart|wheel|bike|traffic|derby|slow-roads|polytrack|hexgl|drive|truck|motorcycle|eggy|parking|highway|tracks|death-chase'),
 ('Sports', r'soccer|basket|football|baseball|bowl|tennis|ping-pong|volley|8-ball|free-kick|wrestle|karate|boxing|golf|hockey|bros'),
 ('Shooting', r'sniper|shoot|tank|gun|archer|bow|1v1|zombs|superhot|war|trigger|time-shooter|getaway|madness|vikings|bloons|plants-vs'),
 ('Clicker & Idle', r'clicker|idle|doge|miner|capybara|learn-to-fly|duck-life|motherload'),
 ('Puzzle', r'2048|puzzle|tetris|tetromin|stack|minesweeper|chess|cut-the-rope|ctr|riddle|quiz|bloxorz|wordle|trap-the-cat|trivia|guess|9007|snail-bob|bob-the-robber|sudoku|we-become|only-level|there-is-no|opposite-day|brain|draw|fireboy'),
 ('Platformer', r'vex|ovo|run|jump|dadish|red-ball|tower|wheely|fancy-pants|tomb|level-devil|geometry|space-is-key|dash|parkour|hook|mario|sm-6|ninja|n-gon|fireblob|square|speedrun|platform|henry|escaping|stealing|infiltrating|fleeing|breaking|zrist|plonky|unicycle|swerve|slope|tunnel|cubefield|helix|dino|flappy|subway|temple'),
 ('Arcade & .io', r'\.io|-io|io$|agar|snake|pac-man|ns-shaft|missiles|crossy|coreball|stickman|stick|ragdoll|random|fruit|happy-wheels|evil-glitch|polybranch|among|tag|house-of-hazards|12-mini|funny|hole'),
]
def category(slug):
    s=slug.lower()
    for name,rx in CATS:
        if re.search(rx,s): return name
    return 'Arcade & .io'

def norm(t): return re.sub(r'[^a-z0-9]','',t.lower().replace('papas','').replace('3kh0',''))

games=[]; seen={}
# 1) games hosted in this repo
pdir=os.path.join(SITE,'projects')
SKIP={'index.html','chill-radio','soundboard','hackertype','fake-virus','tv-static','1'}
for d in sorted(os.listdir(pdir)):
    p=os.path.join(pdir,d)
    if d in SKIP or not os.path.isfile(os.path.join(p,'index.html')): continue
    html=open(os.path.join(p,'index.html'),errors='ignore').read()
    m=re.search(r'<title>([^<|]*)',html); t=(m.group(1).strip() if m else title(d)) or title(d)
    t=t.replace('Idle breakout','Idle Breakout').replace('2048 CUPCAKES','2048 Cupcakes').replace('DOGE2048','Doge 2048')
    img=None
    for f in sorted(os.listdir(p)):
        if re.search(r'\.(png|jpe?g|gif|webp)$',f,re.I) and not re.search(r'arrow|bg|background|loading|icon-?1|favicon',f,re.I): img=f'projects/{d}/{f}'; break
    g={'id':d,'title':t,'cat':category(d),'src':'local','url':f'projects/{d}/'}
    if img: g['img']=img
    games.append(g); seen[norm(t)]=1; seen[norm(d)]=1
# 2) offline pack
for f in sorted(os.listdir(PACK), key=str.lower):
    if not re.search(r'\.html?$',f): continue
    slug=re.sub(r'\.html?$','',f)
    t=title(slug)
    if norm(t) in seen or norm(slug) in seen: continue
    mb=round(os.path.getsize(os.path.join(PACK,f))/1048576,1)
    games.append({'id':'pack-'+slug,'title':t,'cat':category(slug),'src':'pack','url':RAW+f,'mb':mb})
    seen[norm(t)]=1
games.sort(key=lambda g:g['title'].lower())
os.makedirs(os.path.join(SITE,'site'),exist_ok=True)
with open(os.path.join(SITE,'site/games.js'),'w') as fh:
    fh.write('// Game list for Jerry\'s Unblocked School Game Website. Made by site/tools/make_game_list.py.\n// To add a game by hand, use site/extra-games.js instead (this file gets rebuilt).\n')
    fh.write('window.GAMES = '+json.dumps(games,indent=0,ensure_ascii=False)+';\n')
from collections import Counter
print(len(games), Counter(g['cat'] for g in games))
