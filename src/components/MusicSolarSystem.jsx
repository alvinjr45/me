import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded';

const TAU = Math.PI * 2;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const PLANET_SIZES = [29, 18, 25, 21, 24, 29, 18, 22, 32, 21, 26, 20, 27, 19, 32, 23, 34, 21, 25, 19, 29, 20, 26, 22];
const ORBITS = [
  { radius: 0.5, start: 46, period: 42 },
  { radius: 0.75, start: -22, period: 96 },
  { radius: 1, start: 11, period: 256 }
];

function planetSize(index) {
  return PLANET_SIZES[index % PLANET_SIZES.length];
}

function hasRings(index) {
  return index === 10 || index === 20;
}

function createPlanets(count, width, height) {
  const outerX = Math.min(width * 0.455, width / 2 - 23);
  const outerY = Math.min(height * 0.445, height / 2 - 23);
  const radius = Math.min(outerX, outerY);
  // The three lanes hold 4, 8 and 12 of the current 24 playlists.
  const inner = Math.max(1, Math.round(count / 6));
  const middle = Math.round(count / 3);
  const counts = [inner, middle, count - inner - middle];
  let spacing = radius / 4;
  const planets = ORBITS.flatMap((orbit, lane) => {
    const size = counts[lane];
    if (size > 1) spacing = Math.min(spacing, 2 * radius * orbit.radius * Math.sin(Math.PI / size));
    return Array.from({ length: size }, (_, index) => ({
      angle: orbit.start * Math.PI / 180 + index * TAU / size,
      period: orbit.period,
      rx: outerX * orbit.radius,
      ry: outerY * orbit.radius
    }));
  });
  const scale = Math.min(1.16, width / 500, spacing / 41);
  return { planets, scale, targetSize: Math.min(44, Math.floor(spacing)) };
}

// Generate once so playlist selections keep the same starfield.
const stars = Array.from({ length: 120 }, () => {
  const size = 0.7 + Math.random() ** 2 * 1.8;
  return {
    left: `${Math.random() * 100}%`,
    top: `${Math.random() * 100}%`,
    '--star-opacity': 0.3 + Math.random() * 0.5,
    '--star-size': `${size}px`,
    '--star-color': Math.random() < 0.12 ? '#ffe4ba' : '#d5e7ff',
    '--star-glow': size > 2 ? '0 0 5px var(--star-color)' : 'none',
    '--star-animation': Math.random() < 0.35 ? 'music-star-twinkle' : 'none',
    animationDelay: `${-Math.random() * 12}s`,
    animationDuration: `${6 + Math.random() * 6}s`
  };
});

function findLabelOffset(points, index, label, viewport, previous) {
  const planet = points[index];
  const halfWidth = label.width / 2;
  const halfHeight = label.height / 2;
  const limitX = viewport.width / 2 - halfWidth - 4;
  const limitY = viewport.height / 2 - halfHeight - 4;
  const fits = ({ dx, dy }) => {
    const x = planet.x + dx;
    const y = planet.y + dy;
    if (Math.abs(x) > limitX || Math.abs(y) > limitY) return false;
    const clears = (cx, cy, radius) => {
      const gapX = Math.max(0, Math.abs(x - cx) - halfWidth);
      const gapY = Math.max(0, Math.abs(y - cy) - halfHeight);
      return gapX ** 2 + gapY ** 2 >= radius ** 2;
    };
    return clears(0, 0, viewport.sunRadius + 5)
      && points.every((point) => clears(point.x, point.y, point.clearance));
  };

  // Keep the label on the same side while the planet is moving.
  if (previous && fits(previous)) return previous;
  const gap = planet.clearance + 2;
  const candidates = [];
  for (const distance of [gap, gap + 8, gap + 16]) {
    for (const sign of [1, -1]) {
      for (const shift of [0, -0.5, 0.5, -1, 1]) {
        candidates.push({ dx: shift * halfWidth, dy: sign * (distance + halfHeight) });
      }
      candidates.push({ dx: sign * (distance + halfWidth), dy: 0 });
    }
  }
  return candidates.find(fits);
}

function positionCover(button, planet, viewport, size, labelHeight) {
  // Center the artwork on the planet, shifting only enough to clear the window edges.
  const limitX = (viewport.width - size) / 2 - 6;
  const limitY = (viewport.height - size) / 2 - 6;
  const dx = Math.max(-limitX, Math.min(limitX, planet.x)) - planet.x;
  const dy = Math.max(-limitY, Math.min(limitY, planet.y)) - planet.y;
  button.style.setProperty('--preview-x', `${dx}px`);
  button.style.setProperty('--preview-y', `${dy}px`);
  const below = planet.y + dy + labelHeight + 6 <= limitY;
  return { dx, dy: dy + (below ? 1 : -1) * (size / 2 + 6 + labelHeight / 2) };
}

function MusicSolarSystem({ playlists, selectedKey, onSelect, profileUrl }) {
  const stageRef = useRef(null);
  const planetRefs = useRef([]);
  const labelRef = useRef(null);
  const sunRef = useRef(null);
  const elapsed = useRef(0);
  const [viewport, setViewport] = useState(null);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia(REDUCED_MOTION).matches);
  const [hoveredKey, setHoveredKey] = useState(null);
  const [focusedKey, setFocusedKey] = useState(null);
  const [failedArtwork, setFailedArtwork] = useState(null);
  const count = playlists.length;
  const selectedIndex = playlists.findIndex((playlist) => playlist.key === selectedKey);
  const inspectedKey = hoveredKey ?? focusedKey;
  const inspectedIndex = playlists.findIndex((playlist) => playlist.key === inspectedKey);
  const labelIndex = inspectedIndex >= 0 ? inspectedIndex : selectedIndex;
  const labelTitle = playlists[labelIndex]?.title;
  const artwork = playlists[inspectedIndex]?.artwork;
  const previewArtwork = artwork !== failedArtwork ? artwork : null;
  const running = visible && !reducedMotion && inspectedIndex < 0;

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const measure = () => {
      setViewport({ width: stage.clientWidth, height: stage.clientHeight,
        sunRadius: sunRef.current.offsetWidth / 2 });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const media = window.matchMedia(REDUCED_MOTION);
    const updatePreference = () => setReducedMotion(media.matches);
    let inView = false;
    const updateVisibility = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      updateVisibility();
    });
    observer.observe(stageRef.current);
    media.addEventListener('change', updatePreference);
    document.addEventListener('visibilitychange', updateVisibility);
    return () => {
      observer.disconnect();
      media.removeEventListener('change', updatePreference);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);

  useLayoutEffect(() => {
    if (!viewport?.width || !viewport.height || labelIndex < 0) return undefined;
    const stage = stageRef.current;
    const label = labelRef.current;
    const { planets, scale, targetSize } = createPlanets(playlists.length, viewport.width, viewport.height);
    const previewSize = Math.min(144, Math.max(104, Math.min(viewport.width, viewport.height) * 0.3));
    stage.style.setProperty('--preview-size', `${previewSize}px`);
    stage.style.setProperty('--planet-scale', scale);
    stage.style.setProperty('--planet-target', `${targetSize}px`);
    planets.forEach((planet, index) => {
      const radius = planetSize(index) * scale / 2;
      planet.clearance = radius * (hasRings(index) ? 1.5 : 1)
        + (index === labelIndex || index === selectedIndex ? 7 : 2);
    });
    label.removeAttribute('data-docked');
    const dimensions = { width: label.offsetWidth, height: label.offsetHeight };
    let offset;
    let frameId;
    let previousTime = null;

    const paint = () => {
      planets.forEach((planet, index) => {
        const angle = planet.angle + elapsed.current * TAU / planet.period;
        planet.x = Math.cos(angle) * planet.rx;
        planet.y = Math.sin(angle) * planet.ry;
        const button = planetRefs.current[index];
        button.style.transform = `translate3d(${planet.x}px, ${planet.y}px, 0) translate(-50%, -50%)`;
        button.style.setProperty('--light-angle', `${Math.atan2(planet.y, planet.x)}rad`);
      });
      const planet = planets[labelIndex];
      offset = previewArtwork
        ? positionCover(planetRefs.current[labelIndex], planet, viewport, previewSize, dimensions.height)
        : findLabelOffset(planets, labelIndex, dimensions, viewport, offset);
      label.toggleAttribute('data-docked', !offset);
      if (offset) {
        label.style.transform = `translate(${planet.x + offset.dx}px, ${planet.y + offset.dy}px) translate(-50%, -50%)`;
      } else {
        label.style.transform = 'translateX(-50%)';
      }
    };

    const tick = (time) => {
      if (previousTime !== null) elapsed.current += Math.min((time - previousTime) / 1000, 0.05);
      previousTime = time;
      paint();
      frameId = window.requestAnimationFrame(tick);
    };
    paint();
    if (running) frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [labelIndex, playlists, previewArtwork, running, selectedIndex, viewport]);

  return (
    <section className="music-system" aria-label="Orbiting playlist library">
      <header className="music-system__header">
        <span>{count} {count === 1 ? 'playlist' : 'playlists'}</span>
        <a className="music-profile-link" href={profileUrl} target="_blank" rel="noopener noreferrer"
          aria-label="View AJT3 on Apple Music (opens in a new tab)">
          View AJT3 on Apple Music <OpenInNewRounded aria-hidden="true" />
        </a>
      </header>

      <div className="music-system__stage" ref={stageRef} role="group" aria-label="Playlist planets"
        data-motion={running ? 'running' : 'paused'}>
        <div className="music-system__stars" aria-hidden="true">
          {stars.map((star, index) => <i key={index} style={star} />)}
        </div>
        <div className="music-system__sun" ref={sunRef} aria-hidden="true" />
        {playlists.map((playlist, index) => (
          <button key={playlist.key} type="button" className="music-planet"
            ref={(element) => { planetRefs.current[index] = element; }}
            data-preview={index === inspectedIndex && Boolean(previewArtwork)}
            aria-label={`Open ${playlist.title} playlist`} aria-pressed={selectedKey === playlist.key}
            aria-controls="music-playlist-player" onClick={() => onSelect(playlist.key)}
            onPointerEnter={(event) => {
              if (event.pointerType !== 'touch') setHoveredKey(playlist.key);
            }}
            onPointerLeave={() => setHoveredKey(null)}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible')) {
                setHoveredKey(null);
                setFocusedKey(playlist.key);
              }
            }}
            onBlur={() => setFocusedKey(null)}
            style={{ '--planet-color': playlist.color, '--planet-size': `${planetSize(index)}px`,
              '--texture-angle': `${18 + (index * 23) % 130}deg`,
              '--texture-offset': `${(index * 37) % 100}%` }}>
            <span className="music-planet__sphere" aria-hidden="true">
              <span className="music-planet__surface" />
              {hasRings(index) && <span className="music-planet__rings" />}
              {index === inspectedIndex && previewArtwork && (
                <img className="music-planet__cover" key={previewArtwork} src={previewArtwork}
                  alt="" decoding="async" onError={() => setFailedArtwork(previewArtwork)} />
              )}
            </span>
          </button>
        ))}
        <span className="music-system__label" ref={labelRef} aria-hidden="true"
          data-selected={labelIndex === selectedIndex} data-preview={Boolean(previewArtwork)}>
          {labelTitle}
        </span>
      </div>
    </section>
  );
}

export default MusicSolarSystem;
