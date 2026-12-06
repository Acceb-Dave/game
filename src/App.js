import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';

const WIDTH = 900;
const HEIGHT = 600;

function Icon({ name }) {
  const paths = {
    pause: <><path d="M8 5v14M16 5v14" /></>,
    play: <path d="m8 5 11 7-11 7Z" />,
    sound: <><path d="M11 5 6 9H3v6h3l5 4Z" /><path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12" /></>,
    mute: <><path d="M11 5 6 9H3v6h3l5 4Z" /><path d="m16 9 6 6M22 9l-6 6" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {paths[name]}
      </g>
    </svg>
  );
}

function App() {
  const canvasRef = useRef(null);
  const frameRef = useRef(null);
  const keysRef = useRef({});
  const pointerRef = useRef(null);
  const gameRef = useRef(null);
  const audioRef = useRef(null);
  const [status, setStatus] = useState('ready');
  const [score, setScore] = useState(0);
  const [crystals, setCrystals] = useState(0);
  const [lives, setLives] = useState(3);
  const [muted, setMuted] = useState(false);
  const [highScore, setHighScore] = useState(() => Number(localStorage.getItem('neonDashHighScore') || 0));

  const beep = useCallback((frequency, duration = 0.05) => {
    if (muted) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const ctx = audioRef.current || new AudioContext();
      audioRef.current = ctx;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + duration);
    } catch {
      // Audio is optional; the game remains fully playable if it is blocked.
    }
  }, [muted]);

  const createGame = useCallback(() => ({
    player: { x: WIDTH / 2, y: HEIGHT * 0.72, radius: 16, trail: [] },
    enemies: [],
    shards: [],
    particles: [],
    score: 0,
    crystals: 0,
    lives: 3,
    elapsed: 0,
    enemyTimer: 0,
    shardTimer: 0,
    invulnerable: 0,
  }), []);

  const resetGame = useCallback(() => {
    gameRef.current = createGame();
    setScore(0);
    setCrystals(0);
    setLives(3);
    setStatus('playing');
    beep(440, 0.08);
  }, [beep, createGame]);

  useEffect(() => {
    const down = (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'w', 'W', 'a', 'A', 's', 'S', 'd', 'D'].includes(event.key)) {
        event.preventDefault();
      }
      keysRef.current[event.key] = true;
      if (event.key === ' ' && status === 'playing') setStatus('paused');
      else if (event.key === ' ' && status === 'paused') setStatus('playing');
    };
    const up = (event) => { keysRef.current[event.key] = false; };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [status]);

  useEffect(() => {
    gameRef.current = createGame();
  }, [createGame]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = WIDTH * dpr;
    canvas.height = HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let last = performance.now();
    const stars = Array.from({ length: 90 }, (_, i) => ({
      x: (i * 137.5) % WIDTH,
      y: (i * 83.7) % HEIGHT,
      r: 0.5 + (i % 3) * 0.45,
      a: 0.2 + (i % 5) * 0.12,
    }));

    const burst = (game, x, y, color, count = 12) => {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const speed = 60 + Math.random() * 180;
        game.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0.5 + Math.random() * 0.4, maxLife: 0.9, color });
      }
    };

    const loop = (now) => {
      const dt = Math.min((now - last) / 1000, 0.033);
      last = now;
      const game = gameRef.current;

      ctx.clearRect(0, 0, WIDTH, HEIGHT);
      const gradient = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.45, 20, WIDTH / 2, HEIGHT * 0.45, 650);
      gradient.addColorStop(0, '#171c3a');
      gradient.addColorStop(0.55, '#0c1027');
      gradient.addColorStop(1, '#070918');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);

      stars.forEach((star, i) => {
        ctx.globalAlpha = star.a + Math.sin(now * 0.0015 + i) * 0.08;
        ctx.fillStyle = '#cbd2ff';
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      if (status === 'playing') {
        game.elapsed += dt;
        game.score += dt * 10;
        game.enemyTimer -= dt;
        game.shardTimer -= dt;
        game.invulnerable = Math.max(0, game.invulnerable - dt);
        const difficulty = 1 + Math.min(game.elapsed / 45, 1.8);

        if (game.enemyTimer <= 0) {
          game.enemies.push({
            x: 28 + Math.random() * (WIDTH - 56),
            y: -30,
            radius: 14 + Math.random() * 12,
            speed: (120 + Math.random() * 90) * difficulty,
            drift: (Math.random() - 0.5) * 55,
            spin: Math.random() * Math.PI,
          });
          game.enemyTimer = Math.max(0.28, 0.75 - game.elapsed * 0.006);
        }
        if (game.shardTimer <= 0) {
          game.shards.push({ x: 35 + Math.random() * (WIDTH - 70), y: -20, radius: 11, speed: 80 + Math.random() * 40, spin: 0 });
          game.shardTimer = 1.2 + Math.random() * 1.3;
        }

        const player = game.player;
        const keys = keysRef.current;
        let dx = 0;
        let dy = 0;
        if (keys.ArrowLeft || keys.a || keys.A) dx -= 1;
        if (keys.ArrowRight || keys.d || keys.D) dx += 1;
        if (keys.ArrowUp || keys.w || keys.W) dy -= 1;
        if (keys.ArrowDown || keys.s || keys.S) dy += 1;
        if (pointerRef.current) {
          const target = pointerRef.current;
          dx = target.x - player.x;
          dy = target.y - player.y;
          const distance = Math.hypot(dx, dy);
          if (distance < 8) dx = dy = 0;
          else { dx /= distance; dy /= distance; }
        }
        const speed = 330;
        if (dx || dy) {
          player.x = Math.max(player.radius, Math.min(WIDTH - player.radius, player.x + dx * speed * dt));
          player.y = Math.max(player.radius, Math.min(HEIGHT - player.radius, player.y + dy * speed * dt));
          player.trail.unshift({ x: player.x, y: player.y, life: 1 });
        }
        player.trail.forEach((point) => { point.life -= dt * 2.4; });
        player.trail = player.trail.filter((point) => point.life > 0).slice(0, 12);

        game.enemies.forEach((enemy) => {
          enemy.y += enemy.speed * dt;
          enemy.x += enemy.drift * dt;
          enemy.spin += dt * 2;
          if (enemy.x < enemy.radius || enemy.x > WIDTH - enemy.radius) enemy.drift *= -1;
        });
        game.enemies = game.enemies.filter((enemy) => enemy.y < HEIGHT + 40);

        game.shards.forEach((shard) => {
          shard.y += shard.speed * dt;
          shard.spin += dt * 3;
        });
        game.shards = game.shards.filter((shard) => shard.y < HEIGHT + 30);

        game.enemies.forEach((enemy) => {
          if (game.invulnerable <= 0 && Math.hypot(player.x - enemy.x, player.y - enemy.y) < player.radius + enemy.radius * 0.75) {
            game.lives -= 1;
            game.invulnerable = 1.5;
            burst(game, player.x, player.y, '#ff4e78', 18);
            setLives(game.lives);
            beep(100, 0.16);
            if (game.lives <= 0) {
              setStatus('gameover');
              const finalScore = Math.floor(game.score);
              setHighScore((previous) => {
                const next = Math.max(previous, finalScore);
                localStorage.setItem('neonDashHighScore', String(next));
                return next;
              });
            }
          }
        });
        game.shards = game.shards.filter((shard) => {
          if (Math.hypot(player.x - shard.x, player.y - shard.y) < player.radius + shard.radius) {
            game.crystals += 1;
            game.score += 75;
            burst(game, shard.x, shard.y, '#64f4d2', 10);
            setCrystals(game.crystals);
            beep(660, 0.07);
            return false;
          }
          return true;
        });

        game.particles.forEach((particle) => {
          particle.life -= dt;
          particle.x += particle.vx * dt;
          particle.y += particle.vy * dt;
          particle.vx *= 1 - dt * 2;
          particle.vy *= 1 - dt * 2;
        });
        game.particles = game.particles.filter((particle) => particle.life > 0);

        const nextScore = Math.floor(game.score);
        setScore((previous) => previous === nextScore ? previous : nextScore);
      }

      game.player.trail.forEach((point) => {
        ctx.globalAlpha = Math.max(0, point.life) * 0.35;
        ctx.fillStyle = '#65d8ff';
        ctx.beginPath();
        ctx.arc(point.x, point.y, 7, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      game.enemies.forEach((enemy) => {
        ctx.save();
        ctx.translate(enemy.x, enemy.y);
        ctx.rotate(enemy.spin);
        ctx.shadowColor = '#ff4e78';
        ctx.shadowBlur = 18;
        ctx.fillStyle = '#ff537a';
        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
          const angle = i * Math.PI / 4;
          const radius = i % 2 ? enemy.radius * 0.58 : enemy.radius;
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });

      game.shards.forEach((shard) => {
        ctx.save();
        ctx.translate(shard.x, shard.y);
        ctx.rotate(shard.spin);
        ctx.shadowColor = '#64f4d2';
        ctx.shadowBlur = 20;
        ctx.fillStyle = '#64f4d2';
        ctx.beginPath();
        ctx.moveTo(0, -shard.radius);
        ctx.lineTo(shard.radius * 0.7, 0);
        ctx.lineTo(0, shard.radius);
        ctx.lineTo(-shard.radius * 0.7, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });

      game.particles.forEach((particle) => {
        ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, 3, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      const player = game.player;
      if (game.invulnerable <= 0 || Math.floor(game.invulnerable * 10) % 2 === 0) {
        ctx.save();
        ctx.translate(player.x, player.y);
        ctx.shadowColor = '#67b7ff';
        ctx.shadowBlur = 24;
        ctx.fillStyle = '#8edcff';
        ctx.beginPath();
        ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#eafaff';
        ctx.beginPath();
        ctx.arc(-5, -5, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      frameRef.current = requestAnimationFrame(loop);
    };

    frameRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameRef.current);
  }, [beep, createGame, status]);

  const canvasPoint = (event) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (WIDTH / rect.width),
      y: (event.clientY - rect.top) * (HEIGHT / rect.height),
    };
  };

  const handlePointerDown = (event) => {
    if (status !== 'playing') return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointerRef.current = canvasPoint(event);
  };
  const handlePointerMove = (event) => {
    if (pointerRef.current) pointerRef.current = canvasPoint(event);
  };
  const handlePointerUp = () => { pointerRef.current = null; };

  return (
    <main className="game-shell">
      <section className="game-card" aria-label="Neon Dash game">
        <header className="topbar">
          <div className="brand">
            <div className="brand-mark"><span /></div>
            <div>
              <p>ARCADE // 01</p>
              <h1>NEON DASH</h1>
            </div>
          </div>
          <div className="top-actions">
            <button className="icon-button" type="button" aria-label={muted ? 'Turn sound on' : 'Mute sound'} onClick={() => setMuted((value) => !value)}>
              <Icon name={muted ? 'mute' : 'sound'} />
            </button>
            <button className="icon-button" type="button" aria-label={status === 'paused' ? 'Resume game' : 'Pause game'} onClick={() => setStatus((value) => value === 'playing' ? 'paused' : value === 'paused' ? 'playing' : value)} disabled={status === 'ready' || status === 'gameover'}>
              <Icon name={status === 'paused' ? 'play' : 'pause'} />
            </button>
          </div>
        </header>

        <div className="game-area">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label="Game arena"
          />

          {status !== 'playing' && (
            <div className="overlay">
              <div className="overlay-panel">
                {status === 'ready' && <div className="eyebrow">MISSION READY</div>}
                {status === 'paused' && <div className="eyebrow">SYSTEM PAUSED</div>}
                {status === 'gameover' && <div className="eyebrow">SIGNAL LOST</div>}
                <h2>{status === 'ready' ? 'Survive the void.' : status === 'paused' ? 'Take a breath.' : 'Run complete.'}</h2>
                {status === 'gameover' ? (
                  <>
                    <div className="final-score"><span>SCORE</span><strong>{String(score).padStart(5, '0')}</strong></div>
                    <button className="primary-button" type="button" onClick={resetGame}>RUN AGAIN <span>↗</span></button>
                  </>
                ) : status === 'paused' ? (
                  <button className="primary-button" type="button" onClick={() => setStatus('playing')}>RESUME <span>▶</span></button>
                ) : (
                  <button className="primary-button" type="button" onClick={resetGame}>START RUN <span>↗</span></button>
                )}
              </div>
            </div>
          )}
        </div>

        <footer className="stats-bar">
          <div className="stat">
            <span>SCORE</span>
            <strong>{String(score).padStart(5, '0')}</strong>
          </div>
          <div className="stat">
            <span>SHARDS</span>
            <strong className="crystal-count"><i />{String(crystals).padStart(2, '0')}</strong>
          </div>
          <div className="stat lives-stat">
            <span>SHIELDS</span>
            <div className="lives" aria-label={`${lives} shields remaining`}>
              {[0, 1, 2].map((life) => <i key={life} className={life < lives ? 'active' : ''} />)}
            </div>
          </div>
          <div className="stat best-stat">
            <span>BEST</span>
            <strong>{String(highScore).padStart(5, '0')}</strong>
          </div>
        </footer>
      </section>
    </main>
  );
}

export default App;
