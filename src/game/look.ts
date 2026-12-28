import type { Grade } from '@lib/render/FinalPicture';

/** The game's look: muted and cold, but lamps stay warm and the dark stays readable. The same for every mission unless it says otherwise. */
export const GAME_GRADE: Grade = { colour: 0.8, cold: 0.45, contrast: 0.3, bloom: 0.22, grain: 0.16 };
