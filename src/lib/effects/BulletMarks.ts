import type { Vector3 } from 'three';
import { SheetMarks } from './SheetMarks';
import { BULLET_MARKS, markSheet } from './sheets';

export type MarkKind = (typeof BULLET_MARKS)[number];

/** Marks that bullets leave. */
export class BulletMarks extends SheetMarks {
  constructor(most = 250) {
    super(markSheet(), most);
  }

  /** `size` is the width of the picture in metres. */
  mark(kind: MarkKind, point: Vector3, normal: Vector3, size: number): void {
    // Wood tears along the grain; the others can lie any way round
    this.stamp(BULLET_MARKS.indexOf(kind), point, normal, size, kind !== 'wood');
  }
}
