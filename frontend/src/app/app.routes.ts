import type { Routes } from '@angular/router';
import { roleGuard } from './core/role.guard';

export const routes: Routes = [
  { path: '', title: 'Habitaciones · Hotel Bahía', loadComponent: () => import('./pages/catalog/catalog').then((m) => m.Catalog) },
  { path: 'login', title: 'Ingresar · Hotel Bahía', loadComponent: () => import('./pages/login/login').then((m) => m.Login) },
  {
    path: 'reservar',
    title: 'Reservar · Hotel Bahía',
    canActivate: [roleGuard('GUEST', 'RECEPTIONIST', 'ADMIN')],
    loadComponent: () => import('./pages/reserve/reserve').then((m) => m.Reserve),
  },
  {
    path: 'mis-reservas',
    title: 'Mis reservas · Hotel Bahía',
    canActivate: [roleGuard('GUEST', 'RECEPTIONIST', 'ADMIN')],
    loadComponent: () => import('./pages/my-reservations/my-reservations').then((m) => m.MyReservations),
  },
  {
    path: 'recepcion',
    title: 'Recepción · Hotel Bahía',
    canActivate: [roleGuard('ADMIN', 'RECEPTIONIST')],
    loadComponent: () => import('./pages/reception/reception').then((m) => m.Reception),
  },
  {
    path: 'recepcion/reservas/:id',
    title: 'Estadía · Hotel Bahía',
    canActivate: [roleGuard('ADMIN', 'RECEPTIONIST')],
    loadComponent: () => import('./pages/stay/stay').then((m) => m.Stay),
  },
  {
    path: 'dotacion',
    title: 'Dotación · Hotel Bahía',
    canActivate: [roleGuard('ADMIN', 'RECEPTIONIST')],
    loadComponent: () => import('./pages/supplies/supplies').then((m) => m.Supplies),
  },
  {
    path: 'panel',
    title: 'Panel · Hotel Bahía',
    canActivate: [roleGuard('ADMIN')],
    loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
  },
  {
    path: 'inventario',
    title: 'Inventario · Hotel Bahía',
    canActivate: [roleGuard('ADMIN', 'RECEPTIONIST')],
    loadComponent: () => import('./pages/inventory/inventory').then((m) => m.Inventory),
  },
  { path: '**', redirectTo: '' },
];
