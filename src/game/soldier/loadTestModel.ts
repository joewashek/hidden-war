import { loadTestGltf } from '../loadTestGltf';
import { SoldierModel } from './Soldier';

export async function loadTestModel(): Promise<SoldierModel> {
  const [body, moves, rifle] = await Promise.all(['soldier', 'soldier-moves', 'guard-rifle'].map(loadTestGltf));
  return new SoldierModel(body!.scene, rifle!.scene, moves!.animations);
}
