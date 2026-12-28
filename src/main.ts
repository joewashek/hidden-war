import './style.css';
import type { SceneDefinition } from '@playground/defineScene';
import { Playground } from '@playground/Playground';

// Every file in src/scenes is a scene; its file name is its URL hash.
const modules = import.meta.glob<SceneDefinition>('./scenes/*.ts', { eager: true, import: 'default' });
const scenes = new Map(
  Object.entries(modules).map(([path, scene]) => [path.replace(/^.*\/|\.ts$/g, ''), scene]),
);

const nav = document.querySelector<HTMLElement>('#scenes')!;
const playground = new Playground(document.querySelector<HTMLElement>('#viewport')!);

for (const [id, { title }] of scenes) {
  const link = document.createElement('a');
  link.href = `#${id}`;
  link.textContent = title;
  nav.append(link);
}

function openFromHash(): void {
  const requested = location.hash.slice(1);
  const id = scenes.has(requested) ? requested : scenes.keys().next().value;
  if (id === undefined) return;
  for (const link of nav.querySelectorAll('a')) {
    if (link.hash === `#${id}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  playground.load(scenes.get(id)!).catch((error) => console.error(`Scene "${id}" failed to load`, error));
}

addEventListener('hashchange', openFromHash);
openFromHash();
