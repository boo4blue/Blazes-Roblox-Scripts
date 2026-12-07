import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { XrayView } from '../../src/world/underground/xrayView';

describe('X-ray view (connected underground phase 4)', () => {
  const cam = new THREE.PerspectiveCamera();

  it('ghosts every dug mesh in its sources while on and above the soil, following them', () => {
    const tunnels = new THREE.Group();
    tunnels.visible = false; // the real tunnels are hidden on the surface: their ghosts still show
    const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    a.position.set(2, -3, 0);
    tunnels.add(a);
    const caves = new THREE.Group();
    const b = new THREE.Mesh(new THREE.SphereGeometry(1));
    caves.add(b, new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3));
    const x = new XrayView([tunnels, caves]);

    x.update(cam, 0, 0);
    expect(x.group.visible).toBe(false); // off
    expect(x.count).toBe(0);

    x.on = true;
    x.update(cam, 0, 0);
    expect(x.group.visible).toBe(true);
    expect(x.count).toBe(2); // the instanced rocks are not dug parts
    const twin = x.group.children.find((t) => (t as THREE.Mesh).geometry === a.geometry)!;
    expect(new THREE.Vector3().setFromMatrixPosition(twin.matrix).toArray()).toEqual([2, -3, 0]);

    // A chunk remeshed (new geometry) and one removed.
    a.geometry = new THREE.BoxGeometry(2, 1, 1);
    caves.remove(b);
    x.update(cam, 0, 0);
    expect(x.count).toBe(1);
    expect((x.group.children[0] as THREE.Mesh).geometry).toBe(a.geometry);

    // Deep underground (the real walls drawn): hidden.
    x.update(cam, 0, 1);
    expect(x.group.visible).toBe(false);
  });

  it("leaves out the soil's lid (faces just under the ground, facing up), not the dug walls under it", () => {
    const soil = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2)); // top at y = -0.15 (the lid), bottom at -2.15
    box.position.y = -1.15;
    soil.add(box);
    const x = new XrayView([soil], () => 0);
    x.on = true;
    x.update(cam, 0, 0);
    const lid = box.geometry.getAttribute('xrayLid');
    const pos = box.geometry.getAttribute('position');
    const nrm = box.geometry.getAttribute('normal');
    let top = 0;
    let other = 0;
    for (let i = 0; i < pos.count; i++) {
      if (nrm.getY(i) > 0.9) {
        expect(lid.getX(i)).toBe(1);
        top++;
      } else {
        expect(lid.getX(i)).toBe(0);
        other++;
      }
    }
    expect(top).toBeGreaterThan(0);
    expect(other).toBeGreaterThan(0);
  });
});
