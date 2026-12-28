const LATE = 17.6; // milliseconds between frames that means 60 per second isn't reached
const AIM = 13; // what the graphics card should need for a frame, which leaves some room
const ROOM = 9.5; // below this there is room for more dots

/**
 * Finds how sharp the picture can be while keeping 60 frames per second: 1 is every dot of the screen. Ask it now and
 * then, not every frame, as changing the size of the picture costs a moment.
 */
export class SteadySpeed {
  scale = 1;

  constructor(private readonly least = 0.7) {}

  /** Usual milliseconds between frames, and what the graphics card needed, if known. Returns whether the scale changed. */
  judge(between: number, graphics: number | undefined): boolean {
    const before = this.scale;
    let wanted = before;
    // Not only the card's own time: it runs slower on purpose when it has little to do
    if (between > LATE && (graphics === undefined || graphics > AIM)) wanted = before * Math.min(Math.sqrt(AIM / (graphics ?? 17)), 0.95);
    else if (between <= LATE && graphics !== undefined && graphics < ROOM) wanted = before * Math.sqrt(AIM / Math.max(graphics, 4));
    this.scale = Math.min(Math.max(Math.round(wanted * 20) / 20, this.least), 1);
    return this.scale !== before;
  }
}
