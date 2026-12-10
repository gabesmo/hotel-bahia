import type { Routes } from '@angular/router';
import { roleGuard } from './core/role.guard';

export const routes: Routes = [
  { path: '', title: 'Habitaciones · Hotel Bahía', loadComponent: () => import('./pages/catalog/catalog').then((m) => m.Catalog) },
  { path: 'login', title: 'Ingresar · Hotel Bahía', loadComponent: () => import('./pages/login/login').then((m) => m.Login) },
  {
    path: 'inventario',
    title: 'Inventario · Hotel Bahía',
    canActivate: [roleGuard('ADMIN', 'RECEPTIONIST')],
    loadComponent: () => import('./pages/inventory/inventory').then((m) => m.Inventory),
  },
  { path: '**', redirectTo: '' },
];
