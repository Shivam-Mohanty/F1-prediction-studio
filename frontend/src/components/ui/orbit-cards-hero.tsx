import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { ORBIT_FONTS } from './orbit-fonts';

export type HeroNavTarget = 'predictor' | 'telemetry' | 'backtest' | 'globe';

// The design is a fixed 1440x981 stage; it is scaled cleanly to the viewport width.
const CSS = `
:where(.oh *){box-sizing:border-box;margin:0;padding:0}
.oh{position:relative;width:100%;height:calc(981px * var(--oh-s,1));overflow:hidden;background:#000000}
.oh .oh-stage{position:absolute;left:0;top:0;width:1440px;height:981px;transform:scale(var(--oh-s,1));transform-origin:0 0;font-family:"Orbit Inter",Inter,system-ui,sans-serif;color:#f8fafc;-webkit-font-smoothing:antialiased;line-height:normal;letter-spacing:normal;text-align:left;font-weight:400;background:radial-gradient(ellipse 52% 44% at 50% 68%, rgba(225,6,0,0.11), rgba(20,25,38,0.22) 45%, #000000 74%)}
.oh a,.oh button{color:inherit;text-decoration:none;font-family:inherit;border:none;background:none}
.oh .abs{position:absolute}

/* nav */
.oh .logo{left:84px;top:30px;font-size:22px;font-weight:600;letter-spacing:-.035em;line-height:28px;color:#ffffff;cursor:pointer}
.oh .logo sup{font-size:13px;font-weight:700;vertical-align:top;position:relative;top:-2px;margin-left:2px;line-height:inherit;color:#e10600}
.oh .menu{left:430px;top:26px;width:580px;height:38px;border-radius:19px;background:rgba(18,20,26,0.9);box-shadow:inset 0 0 0 1px rgba(255,255,255,0.12),0 8px 24px -8px rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:space-between;padding:0 5px;backdrop-filter:blur(12px)}
.oh .menu button{height:30px;padding:0 16px;border-radius:15px;display:inline-flex;align-items:center;justify-content:center;font-size:13.2px;font-weight:500;color:#cbd5e1;letter-spacing:-.01em;white-space:nowrap;cursor:pointer;transition:background .2s,color .2s}
.oh .menu button:hover{background:rgba(255,255,255,0.12);color:#ffffff}
.oh .menu button.on{background:rgba(255,255,255,0.12);color:#ffffff;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.14)}
.oh .app{left:1202px;top:26px;width:154px;height:38px;border-radius:19px;background:#e10600;color:#ffffff;display:flex;align-items:center;justify-content:center;gap:7px;font-size:13.4px;font-weight:600;letter-spacing:-.01em;cursor:pointer;box-shadow:0 8px 24px -8px rgba(225,6,0,0.65);transition:background .2s,transform .2s}
.oh .app:hover{background:#ff1e17}
.oh .app svg,.oh .btn svg{width:12px;height:12px;transition:transform .3s cubic-bezier(.3,1.4,.5,1)}
.oh .app:hover svg{transform:translate(2px,-2px)}

/* headline */
.oh .h1{left:0;right:0;top:128px;text-align:center;font-family:"Orbit Newsreader",Newsreader,serif;color:#ffffff}
.oh .h1 .l1{display:block;font-weight:500;font-size:100px;line-height:88px;font-variation-settings:'opsz' 72;letter-spacing:-.065em;word-spacing:.08em;transform:translateX(-3px) scaleX(.95)}
.oh .h1 .l2{display:block;font-style:italic;font-weight:400;font-size:96px;line-height:88px;font-variation-settings:'opsz' 72;letter-spacing:-.062em;word-spacing:.08em;transform:translateX(2px) scaleX(.985);color:#f1f5f9}
.oh .sub{left:0;right:0;top:322px;text-align:center;font-size:16.5px;line-height:22.5px;color:#94a3b8;letter-spacing:-.01em}
.oh .btn{top:392px;height:48px;border-radius:24px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:15px;font-weight:600;letter-spacing:-.015em;cursor:pointer;transition:transform .2s,background .2s,box-shadow .2s}
.oh .go{left:526px;width:194px;background:#ffffff;color:#0b0e14;box-shadow:0 12px 30px -12px rgba(255,255,255,0.45)}
.oh .go:hover{background:#f1f5f9}
.oh .go:hover svg{transform:translateX(3px)}
.oh .watch{left:734px;width:180px;background:rgba(255,255,255,0.06);color:#ffffff;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.16),0 8px 22px -12px rgba(0,0,0,0.6)}
.oh .watch:hover{background:rgba(255,255,255,0.11)}
.oh .watch i{width:21px;height:21px;border-radius:50%;background:#e10600;display:grid;place-items:center;font-style:normal}
.oh .watch i svg{width:11px;height:11px}

/* centre: the F1 car in its 3D orbit of curved glass cards */
.oh .scene{left:0;top:0;width:1440px;height:981px;perspective:1980px;perspective-origin:720px 520px;pointer-events:none}
.oh .world{position:absolute;inset:0;transform-style:preserve-3d}
.oh .car{position:absolute;left:330px;top:450px;width:780px;height:520px;max-width:none;object-fit:contain;transform:translateZ(0);mix-blend-mode:lighten;-webkit-mask-image:radial-gradient(ellipse 68% 64% at 50% 52%, black 55%, transparent 100%);mask-image:radial-gradient(ellipse 68% 64% at 50% 52%, black 55%, transparent 100%)}
.oh .ringwrap{position:absolute;left:724px;top:695px;width:0;height:0;transform-style:preserve-3d}
.oh .orb{position:absolute;left:0;top:0;transform-style:preserve-3d;transform:rotateX(-16deg) rotateZ(-11deg)}
.oh .spin,.oh .pnl{position:absolute;left:0;top:0;transform-style:preserve-3d}
.oh .path{position:absolute;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.12);clip-path:inset(0 0 50% 0)}
.oh .st{position:absolute;overflow:hidden;transition:opacity .5s}
.oh .pn{position:absolute;left:0;top:0;border-radius:14px;overflow:hidden}
.oh .pn.glass{background:linear-gradient(100deg,rgba(24,28,38,0.92),rgba(16,19,27,0.88) 45%,rgba(30,35,48,0.86));box-shadow:inset 0 0 0 1px rgba(255,255,255,0.14),inset 0 -14px 24px rgba(0,0,0,0.35)}
.oh .pn.tile{background:linear-gradient(135deg,rgba(20,24,34,0.94),rgba(11,14,20,0.92));box-shadow:inset 0 0 0 1px rgba(255,255,255,0.12)}
.oh .pn.tile-red{background:radial-gradient(circle at 25% 30%,rgba(225,6,0,0.28),transparent 62%),linear-gradient(135deg,rgba(22,26,36,0.95),rgba(10,12,18,0.95));box-shadow:inset 0 0 0 1px rgba(225,6,0,0.3)}
.oh .pn.tile-cyan{background:radial-gradient(circle at 75% 35%,rgba(56,189,248,0.22),transparent 60%),linear-gradient(135deg,rgba(18,24,36,0.95),rgba(10,13,20,0.95));box-shadow:inset 0 0 0 1px rgba(56,189,248,0.25)}
.oh .pn.drk{background:linear-gradient(90deg,#11141c,#1e2536 65%,#2b3449);box-shadow:inset 0 0 0 1px rgba(255,255,255,0.1)}
.oh .pn .ct{position:absolute;inset:0;transition:opacity .35s}
.oh .bk .pn .ct{opacity:0}
.oh .bk .pn,.oh .bk .pn.tile,.oh .bk .pn.tile-red,.oh .bk .pn.tile-cyan,.oh .bk .pn.drk{background:rgba(15,18,24,0.65)!important;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.05)}
.oh .pn i{position:absolute;left:16px;top:50%;width:26px;height:26px;margin-top:-13px;border-radius:8px;display:grid;place-items:center;box-shadow:inset 0 1px 0 rgba(255,255,255,0.35)}
.oh .pn i svg{width:13px;height:13px}
.oh .pn b{position:absolute;left:52px;right:16px;font-size:17px;font-weight:600;letter-spacing:-.025em;color:#f8fafc;line-height:20px;white-space:nowrap}
.oh .pn small{position:absolute;left:52px;right:16px;font-size:10.5px;color:#94a3b8;letter-spacing:-.005em;white-space:nowrap}
.oh .ic-r{background:linear-gradient(150deg,#ff3b30,#e10600)}.oh .ic-b{background:linear-gradient(150deg,#60a5fa,#2563eb)}.oh .ic-o{background:linear-gradient(150deg,#fb923c,#ea580c)}.oh .ic-g{background:linear-gradient(150deg,#4ade80,#16a34a)}.oh .ic-p{background:linear-gradient(150deg,#c084fc,#7c3aed)}.oh .ic-t{background:linear-gradient(150deg,#2dd4bf,#0d9488)}

/* connector SVG curves */
.oh .lines{left:0;top:0;width:1440px;height:981px;pointer-events:none;overflow:visible}
.oh .lines path{fill:none;stroke:rgba(255,255,255,0.16);stroke-width:1.1}
.oh .lines .pulse{stroke:#e10600;stroke-width:1.6;stroke-linecap:round;stroke-dasharray:26 600;animation:oh-pulse 5.5s cubic-bezier(.45,0,.3,1) 2.6s infinite both}
.oh .lines .pulse.r{stroke:#f8fafc;animation-delay:4.4s}

/* floating cards */
.oh .card{position:absolute;border-radius:24px;background:#0f1219;box-shadow:0 1px 0 rgba(255,255,255,0.08) inset,0 0 0 1px rgba(255,255,255,0.1),0 24px 48px -20px rgba(0,0,0,0.9)}
.oh .cardL{left:108px;top:264px;width:214px;height:202px;transform:rotate(-6deg)}
.oh .cardR{left:1122px;top:366px;width:206px;height:194px;transform:rotate(8deg);border-radius:22px}
.oh .cardL .wave{position:absolute;left:28px;top:28px;width:36px;height:36px;border-radius:50%;background:rgba(225,6,0,0.16);box-shadow:inset 0 0 0 1px rgba(225,6,0,0.35);display:flex;align-items:center;justify-content:center;gap:2.4px}
.oh .wave b{width:2px;border-radius:2px;background:#e10600;animation:oh-eq 1.2s ease-in-out infinite}
.oh .wave b:nth-child(even){background:#f8fafc}
.oh .wave b:nth-child(1){height:5px;animation-delay:-.2s}.oh .wave b:nth-child(2){height:11px;animation-delay:-.5s}.oh .wave b:nth-child(3){height:16px;animation-delay:-.1s}.oh .wave b:nth-child(4){height:11px;animation-delay:-.7s}.oh .wave b:nth-child(5){height:5px;animation-delay:-.35s}
.oh .card h4{position:absolute;font-size:16.5px;line-height:20.5px;font-weight:600;letter-spacing:-.025em;color:#f8fafc}
.oh .card p{position:absolute;font-size:12.8px;line-height:17px;color:#94a3b8;letter-spacing:-.01em}
.oh .cardL h4{left:28px;top:80px;right:20px}.oh .cardL p{left:28px;top:132px;right:20px}
.oh .cardR h4{left:26px;top:78px;right:18px}.oh .cardR p{left:26px;top:130px;right:18px}
.oh .stack{position:absolute;left:26px;top:26px;display:flex}
.oh .stack i{width:28px;height:28px;border-radius:50%;box-shadow:0 0 0 2px #0f1219;margin-right:-7px;display:grid;place-items:center;font-style:normal;font-size:9px;font-weight:700;color:#ffffff}
.oh .stack i.plus{background:#1b2230;font-size:16px;font-weight:400;color:#f8fafc;box-shadow:0 4px 12px -4px rgba(0,0,0,0.5),0 0 0 2px #0f1219}

/* badge */
.oh .badge{left:1265px;top:165px;width:90px;height:90px}
.oh .badge .orb{width:90px;height:90px;animation:oh-spin 22s linear infinite}
.oh .badge text{font-family:"Orbit Inter",Inter,sans-serif;font-size:8.4px;font-weight:600;letter-spacing:.18em;fill:#cbd5e1}
.oh .badge .star{position:absolute;left:30.5px;top:30.5px;width:29px;height:29px}

/* corners */
.oh .tl-line{left:84px;top:731px;width:29px;height:2px;background:#e10600;border-radius:1px}
.oh .trusted{left:84px;top:747px;font-size:15.5px;line-height:20px;color:#94a3b8;letter-spacing:-.01em}
.oh .avs{left:84px;top:803px;display:flex}
.oh .avs i{width:30px;height:30px;border-radius:50%;box-shadow:0 0 0 2.5px #000000;margin-right:-7px;display:grid;place-items:center;font-style:normal}
.oh .avs i.plus{background:#151b27;font-size:18px;font-weight:400;color:#f8fafc;box-shadow:inset 0 0 0 1px rgba(255,255,255,0.16),0 0 0 2.5px #000000}
.oh .br-star{left:1271px;top:771px;width:22px;height:24px}
.oh .br-line{left:1224px;top:814px;width:28px;height:2px;background:#e10600;border-radius:1px}
.oh .calm{left:1270px;top:810px;font-size:16px;line-height:19.5px;color:#94a3b8;letter-spacing:-.01em}

/* motion */
@keyframes oh-rise{from{opacity:0;translate:0 18px;filter:blur(12px)}to{opacity:1;translate:0 0;filter:blur(0)}}
@keyframes oh-drop{from{opacity:0;transform:translateY(-12px)}to{opacity:1;transform:none}}
@keyframes oh-head{from{opacity:0;transform:translateY(70px) scale(.96);filter:blur(14px)}to{opacity:1;transform:none;filter:none}}
@keyframes oh-popL{from{opacity:0;transform:rotate(-16deg) translate(-30px,20px) scale(.86);filter:blur(8px)}to{opacity:1;transform:rotate(-6deg);filter:none}}
@keyframes oh-popR{from{opacity:0;transform:rotate(18deg) translate(30px,20px) scale(.86);filter:blur(8px)}to{opacity:1;transform:rotate(8deg);filter:none}}
@keyframes oh-floatA{0%,100%{translate:0 0;rotate:0deg}50%{translate:0 -9px;rotate:-1.2deg}}
@keyframes oh-floatB{0%,100%{translate:0 0;rotate:0deg}50%{translate:0 -8px;rotate:1.4deg}}
@keyframes oh-draw{from{stroke-dashoffset:var(--len)}to{stroke-dashoffset:0}}
@keyframes oh-pulse{0%{stroke-dashoffset:26;opacity:0}8%{opacity:1}55%{opacity:1}70%,100%{stroke-dashoffset:-330;opacity:0}}
@keyframes oh-spin{to{transform:rotate(360deg)}}
@keyframes oh-twinkle{0%,100%{transform:scale(1) rotate(0)}50%{transform:scale(.78) rotate(45deg)}}
@keyframes oh-eq{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.45)}}
@keyframes oh-pop{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}
@keyframes oh-ringin{from{transform:translateY(60px) scale(.72)}to{transform:none}}
@keyframes oh-facein{from{opacity:0}to{opacity:1}}

.oh .in-nav{animation:oh-drop .8s cubic-bezier(.2,.8,.2,1) .1s both}
.oh .h1 .l1{animation:oh-rise 1s cubic-bezier(.2,.8,.2,1) .25s both}
.oh .h1 .l2{animation:oh-rise 1s cubic-bezier(.2,.8,.2,1) .42s both}
.oh .sub{animation:oh-rise .9s cubic-bezier(.2,.8,.2,1) .62s both}
.oh .go{animation:oh-rise .8s cubic-bezier(.2,.8,.2,1) .78s both}
.oh .watch{animation:oh-rise .8s cubic-bezier(.2,.8,.2,1) .86s both}
.oh .car{animation:oh-head 1.5s cubic-bezier(.2,.8,.2,1) .45s both}
.oh .ringwrap{animation:oh-ringin 1.8s cubic-bezier(.2,.8,.2,1) .7s both}
.oh .st,.oh .path{animation:oh-facein 1.2s ease .9s both}
.oh .cardL{animation:oh-popL 1.1s cubic-bezier(.2,1.25,.35,1) 1.05s both}
.oh .cardR{animation:oh-popR 1.1s cubic-bezier(.2,1.25,.35,1) 1.2s both}
.oh .cardL .float{animation:oh-floatA 6s ease-in-out 2.2s infinite}
.oh .cardR .float{animation:oh-floatB 6.8s ease-in-out 2.6s infinite}
.oh .float{position:absolute;inset:0;border-radius:inherit}
.oh .lines .base{stroke-dasharray:var(--len);animation:oh-draw 1.3s cubic-bezier(.5,0,.2,1) 1.5s both}
.oh .badge{animation:oh-pop .9s cubic-bezier(.2,1.3,.4,1) 1s both}
.oh .badge .star,.oh .br-star{animation:oh-twinkle 4s ease-in-out 2s infinite}
.oh .corner{animation:oh-rise 1s cubic-bezier(.2,.8,.2,1) 1.25s both}
.oh .avs i{animation:oh-pop .6s cubic-bezier(.2,1.4,.4,1) both}
.oh .avs i:nth-child(1){animation-delay:1.4s}.oh .avs i:nth-child(2){animation-delay:1.48s}.oh .avs i:nth-child(3){animation-delay:1.56s}.oh .avs i:nth-child(4){animation-delay:1.64s}.oh .avs i:nth-child(5){animation-delay:1.74s}

/* screenshots and ?still: show the settled design */
.oh.still *,.oh.still *::before{animation:none!important}
.oh.still .lines .pulse{display:none}
`;

const ICON_SVG =
  '<svg viewBox="0 0 12 12" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8.5L4.5 5.5L7 7.5L10.5 3.5"/></svg>';

const TELEMETRY_WAVE_SVG =
  '<svg viewBox="0 0 140 60" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;opacity:0.55"><path d="M0 44 Q20 12 42 36 T88 22 T140 30" fill="none" stroke="#e10600" stroke-width="2"/><path d="M0 48 Q26 24 52 40 T104 28 T140 38" fill="none" stroke="#38bdf8" stroke-width="1.4" opacity="0.7"/></svg>';

type CardExtra = [string, string, string];
type Panel = [number, number, number, number, string, CardExtra | string | undefined];

// [angle, arc, y, height, kind, extra]
// Generous arc widths (36-42deg => ~213-248px) ensure zero right-edge text clipping on any card.
const PANELS: Panel[] = [
  [-20, 36, -34, 82, 'card', ['ic-r', 'Predictions', 'Win & podium odds.']],
  [24, 40, 88, 76, 'card', ['ic-b', 'Telemetry', 'Speed, throttle & delta.']],
  [68, 40, -18, 78, 'card', ['ic-o', 'What-If Lab', 'Rain & grid penalties.']],
  [-56, 26, 82, 84, 'tile', 'red'],
  [44, 24, 152, 72, 'tile', 'cyan'],
  [-102, 38, -28, 86, 'card', ['ic-g', 'Tire Stints', 'Compound pace curves.']],
  [110, 20, -24, 86, 'drk', undefined],
  [-110, 22, 88, 72, 'tile', 'red'],
  [-136, 16, 70, 76, 'glass', undefined],
  [126, 40, 108, 74, 'card', ['ic-p', 'Backtest', 'Model vs grid baseline.']],
  [168, 36, -26, 86, 'card', ['ic-t', '3D Globe', '33 circuits mapped.']],
  [-176, 24, 72, 80, 'tile', 'cyan'],
  [-152, 20, -25, 92, 'glass', undefined],
  [-172, 18, 146, 52, 'glass', undefined],
];

const TEAM_DOTS = ['#3671C6', '#E8002D', '#FF8000', '#27F4D2'];

function renderPanelInner(
  kind: string,
  extra: CardExtra | string | undefined,
  W: string,
  H: number
) {
  if (kind === 'card' && Array.isArray(extra)) {
    return (
      '<div class="pn glass" style="width:' +
      W +
      'px;height:' +
      H +
      'px"><div class="ct"><i class="' +
      extra[0] +
      '">' +
      ICON_SVG +
      '</i><b style="top:' +
      (H / 2 - 21) +
      'px">' +
      extra[1] +
      '</b><small style="top:' +
      (H / 2 + 4) +
      'px">' +
      extra[2] +
      '</small></div></div>'
    );
  }
  if (kind === 'tile') {
    const cls = extra === 'red' ? 'tile-red' : 'tile-cyan';
    return (
      '<div class="pn tile ' +
      cls +
      '" style="width:' +
      W +
      'px;height:' +
      H +
      'px"><div class="ct">' +
      TELEMETRY_WAVE_SVG +
      '</div></div>'
    );
  }
  return '<div class="pn ' + kind + '" style="width:' + W + 'px;height:' + H + 'px"></div>';
}

const Arrow = ({ d }: { d: string }) => (
  <svg
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d={d} />
  </svg>
);

export interface OrbitHeroProps {
  brand?: string;
  titleLine1?: string;
  titleLine2?: string;
  subtitle?: string;
  primaryCta?: string;
  secondaryCta?: string;
  ringSeconds?: number;
  className?: string;
  onNavigate?: (target: HeroNavTarget) => void;
}

const NAV_ITEMS: { id: HeroNavTarget; label: string }[] = [
  { id: 'predictor', label: 'Race Predictor' },
  { id: 'telemetry', label: 'Telemetry & Race' },
  { id: 'backtest', label: 'Model Backtest' },
  { id: 'globe', label: 'Circuit Globe' },
];

export function OrbitHero({
  brand = 'Apex',
  titleLine1 = 'Predict every lap',
  titleLine2 = 'before lights out.',
  subtitle = 'Post-qualifying ML race predictions, live lap telemetry,\nand 3D circuit analytics — all in one pit-wall studio.',
  primaryCta = 'Launch Predictor',
  secondaryCta = 'Explore 3D Globe',
  ringSeconds = 46,
  className,
  onNavigate,
}: OrbitHeroProps) {
  const root = useRef<HTMLElement>(null);
  const spinRef = useRef<HTMLDivElement>(null);

  // Scale the 1440px stage cleanly to the section's width.
  useLayoutEffect(() => {
    const el = root.current!;
    const ro = new ResizeObserver(([e]) => {
      el.style.setProperty('--oh-s', String(e.contentRect.width / 1440));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Build and animate the 3D tilted cylindrical ring of curved dark-glass panels.
  useLayoutEffect(() => {
    const rootEl = root.current!;
    const spin = spinRef.current!;
    if (navigator.webdriver || /[?&]still/.test(location.search)) {
      rootEl.classList.add('still');
    }
    const R = 339;
    const MAXSTEP = 3.4;
    const SPEED = 360 / ringSeconds;

    spin.innerHTML = '';
    spin.parentNode!.querySelector('.path')?.remove();
    const path = document.createElement('div');
    path.className = 'path';
    path.style.cssText =
      'width:' +
      2 * (R + 3) +
      'px;height:' +
      2 * (R + 3) +
      'px;left:' +
      -(R + 3) +
      'px;top:' +
      -(R + 3) +
      'px;transform:translateY(-52px) rotateX(90deg)';
    spin.parentNode!.insertBefore(path, spin);

    const built = PANELS.map((p) => {
      const [phi, arc, y, H, kind, extra] = p;
      const n = Math.ceil(arc / MAXSTEP);
      const d = arc / n;
      const rad = Math.PI / 180;
      const W = R * arc * rad;
      const slice = W / n;
      const chord = 2 * R * Math.sin((d * rad) / 2) + 1.2;
      const el = document.createElement('div');
      let html = '';
      el.className = 'pnl';
      for (let i = 0; i < n; i++) {
        const a = phi - arc / 2 + d * (i + 0.5);
        html +=
          '<div class="st" style="width:' +
          chord.toFixed(2) +
          'px;height:' +
          H +
          'px;left:' +
          (-chord / 2).toFixed(2) +
          'px;top:' +
          (y - H / 2) +
          'px;transform:rotateY(' +
          a.toFixed(3) +
          'deg) translateZ(' +
          (R * Math.cos((d * rad) / 2)).toFixed(2) +
          'px)"><div style="position:absolute;top:0;left:' +
          (-(i * slice) - (chord - slice) / 2).toFixed(2) +
          'px">' +
          renderPanelInner(kind, extra, W.toFixed(1), H) +
          '</div></div>';
      }
      el.innerHTML = html;
      spin.appendChild(el);
      return { el, phi, back: null as boolean | null };
    });

    const place = (angle: number) => {
      spin.style.transform = 'rotateY(' + angle.toFixed(2) + 'deg)';
      built.forEach((p) => {
        const isBack = Math.cos(((p.phi + angle) * Math.PI) / 180) < 0.02;
        if (isBack !== p.back) {
          p.back = isBack;
          p.el.classList.toggle('bk', isBack);
        }
      });
    };

    place(0);
    if (rootEl.classList.contains('still')) return () => path.remove();

    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      place(((now - t0) / 1000) * SPEED);
      raf = requestAnimationFrame(tick);
    };
    tick(t0);
    return () => {
      cancelAnimationFrame(raf);
      path.remove();
    };
  }, [ringSeconds]);

  const sub = subtitle.split('\n');
  const go = (target: HeroNavTarget) => onNavigate?.(target);

  return (
    <section ref={root} className={'oh' + (className ? ' ' + className : '')}>
      <style>{ORBIT_FONTS + CSS}</style>
      <div className="oh-stage">
        <button
          type="button"
          className="abs logo in-nav"
          onClick={() => go('predictor')}
        >
          {brand}
          <sup>°</sup>
        </button>

        <nav className="abs menu in-nav" aria-label="Studio navigation">
          {NAV_ITEMS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={idx === 0 ? 'on' : undefined}
              onClick={() => go(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          className="abs app in-nav"
          onClick={() => go('predictor')}
        >
          Launch Studio <Arrow d="M3 9L9 3M4 3h5v5" />
        </button>

        <h1 className="abs h1">
          <span className="l1">{titleLine1}</span>
          <span className="l2">{titleLine2}</span>
        </h1>
        <p className="abs sub">
          {sub.map((line, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {line}
            </span>
          ))}
        </p>

        <button
          type="button"
          className="abs btn go"
          onClick={() => go('predictor')}
        >
          {primaryCta} <Arrow d="M1.5 6h9M7 2.5L10.5 6 7 9.5" />
        </button>
        <button
          type="button"
          className="abs btn watch"
          onClick={() => go('globe')}
        >
          <i>
            <svg viewBox="0 0 12 12" fill="none" stroke="#fff" strokeWidth="1.2">
              <circle cx="6" cy="6" r="4.5" />
              <path d="M1.5 6h9M6 1.5c1.4 1.3 1.4 7.7 0 9M6 1.5c-1.4 1.3-1.4 7.7 0 9" />
            </svg>
          </i>
          {secondaryCta}
        </button>

        <svg className="abs lines" viewBox="0 0 1440 981">
          <path
            className="base"
            style={{ '--len': '240' } as CSSProperties}
            d="M219 446C219 520 262 598 420 612"
          />
          <path
            className="base"
            style={{ '--len': '230' } as CSSProperties}
            d="M1216 548C1214 604 1176 646 1016 662"
          />
          <path
            className="pulse"
            d="M219 446C219 520 262 598 420 612"
          />
          <path
            className="pulse r"
            d="M1216 548C1214 604 1176 646 1016 662"
          />
        </svg>

        <div className="abs scene">
          <div className="world">
            <img className="car" src="/f1-hero-car.jpg" alt="Formula 1 car" />
            <div className="ringwrap">
              <div className="orb">
                <div className="spin" ref={spinRef} />
              </div>
            </div>
          </div>
        </div>

        <div className="card cardL">
          <div
            className="float card"
            style={{
              position: 'absolute',
              inset: 0,
              boxShadow: 'none',
              background: 'transparent',
            }}
          >
            <span className="wave">
              <b />
              <b />
              <b />
              <b />
              <b />
            </span>
            <h4>
              Turn qualifying data
              <br />
              into win odds.
            </h4>
            <p>
              Calibrated across
              <br />9 F1 seasons.
            </p>
          </div>
        </div>

        <div className="card cardR">
          <div
            className="float card"
            style={{
              position: 'absolute',
              inset: 0,
              boxShadow: 'none',
              background: 'transparent',
            }}
          >
            <span className="stack">
              {TEAM_DOTS.map((hex) => (
                <i key={hex} style={{ backgroundColor: hex }} />
              ))}
              <i className="plus">+</i>
            </span>
            <h4>
              Every circuit, every
              <br />
              telemetry trace.
            </h4>
            <p>
              2018–2026 history
              <br />
              &amp; live laps.
            </p>
          </div>
        </div>

        <div className="abs badge">
          <svg className="orb" viewBox="0 0 90 90">
            <defs>
              <path
                id="oh-circ"
                d="M45 45m-36 0a36 36 0 1 1 72 0a36 36 0 1 1 -72 0"
              />
            </defs>
            <text>
              <textPath href="#oh-circ" startOffset="0" textLength="222">
                POST-QUALI ML • F1 STUDIO •
              </textPath>
            </text>
          </svg>
          <svg className="star" viewBox="-15 -15 30 30">
            <path
              d="M0-15C1-4 3-1.6 13 0C3 1.6 1 4 0 15C-1 4-3 1.6-13 0C-3-1.6-1-4 0-15Z"
              fill="#e10600"
            />
          </svg>
        </div>

        <span className="abs tl-line corner" />
        <p className="abs trusted corner">
          196 Grands Prix across
          <br />
          33 world circuits.
        </p>
        <div className="abs avs">
          {TEAM_DOTS.map((hex) => (
            <i key={`corner-${hex}`} style={{ backgroundColor: hex }} />
          ))}
          <i className="plus">+</i>
        </div>

        <svg className="abs br-star" viewBox="-11 -12 22 24">
          <path
            d="M0-12C.8-3.2 2.4-1.2 10 0C2.4 1.2.8 3.2 0 12C-.8 3.2-2.4 1.2-10 0C-2.4-1.2-.8-3.2 0-12Z"
            fill="#f8fafc"
          />
        </svg>
        <span className="abs br-line corner" />
        <p className="abs calm corner">
          Less guesswork.
          <br />
          More pace.
        </p>
      </div>
    </section>
  );
}

export default OrbitHero;
