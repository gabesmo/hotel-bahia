import type { ComponentFixture } from '@angular/core/testing';

/**
 * Tras `req.flush()`, los componentes que usan `await firstValueFrom(...)` actualizan sus
 * signals en microtareas posteriores; se deja correr la cola y luego se espera el render.
 */
export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await fixture.whenStable();
}
