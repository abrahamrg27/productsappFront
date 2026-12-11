import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService, Tour } from './services/api.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private api = inject(ApiService);

  // Navegación
  activeTab = signal<'tours' | 'orders' | 'auth'>('tours');
  authMode = signal<'login' | 'register'>('login');

  // Sesión
  token = signal<string | null>(localStorage.getItem('sma_token'));
  user = signal<any>(JSON.parse(localStorage.getItem('sma_user') || 'null'));

  // Formularios Auth
  loginForm = { email: '', password: '' };
  registerForm = {
    name: '',
    email: '',
    password: '',
    phone: '',
    role: 'TOURIST',
  };

  // Catálogo y Reserva
  tours = signal<Tour[]>([]);
  selectedTour = signal<Tour | null>(null);
  bookingQuantity = signal<number>(2);
  bookingForm = {
    customerEmail: '',
    tourDate: '2026-12-20T10:00',
    notes: '2 adultos',
  };

  // Historial y Consulta de Orden
  recentOrderIds = signal<string[]>(
    JSON.parse(localStorage.getItem('sma_orders') || '[]')
  );
  lookupOrderId = '';
  trackedOrder = signal<any>(null);

  // Estado UI
  loading = signal(false);
  errorMsg = signal<string | null>(null);
  successMsg = signal<string | null>(null);

  totalPreview = computed(() => {
    const t = this.selectedTour();
    const qty = Math.max(1, Number(this.bookingQuantity()) || 1);
    return t ? t.price * qty : 0;
  });

  ngOnInit(): void {
    this.loadTours();
    const savedToken = this.token();
    if (savedToken) {
      this.api.verifyToken(savedToken).subscribe({
        next: (res) => {
          if (res?.user) {
            this.user.set(res.user);
            this.bookingForm.customerEmail = res.user.email || '';
          }
        },
        error: () => this.logout(),
      });
    }
  }

  loadTours(): void {
    this.api.getTours().subscribe({
      next: (res) => {
        const list = Array.isArray(res) ? res : res?.data || [];
        this.tours.set(list);
      },
      error: () =>
        this.errorMsg.set(
          'No se pudieron cargar los tours. Verifica que client-gateway esté corriendo en el puerto 3000.'
        ),
    });
  }

  onLogin(): void {
    this.clearAlerts();
    this.loading.set(true);
    this.api.login(this.loginForm).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.saveSession(res.user, res.token);
        this.successMsg.set(`¡Bienvenido, ${res.user?.name || res.user?.email}!`);
        this.activeTab.set('tours');
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(this.extractError(err, 'Credenciales inválidas.'));
      },
    });
  }

  onRegister(): void {
    this.clearAlerts();
    this.loading.set(true);
    const payload: any = {
      name: this.registerForm.name,
      email: this.registerForm.email,
      password: this.registerForm.password,
    };
    if (this.registerForm.phone.trim()) payload.phone = this.registerForm.phone.trim();
    if (this.registerForm.role.trim()) payload.role = this.registerForm.role.trim();

    this.api.register(payload).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.saveSession(res.user, res.token);
        this.successMsg.set('Cuenta creada correctamente.');
        this.activeTab.set('tours');
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(
          this.extractError(
            err,
            'Revisa los datos (la contraseña requiere mayúscula, minúscula, número y símbolo).'
          )
        );
      },
    });
  }

  saveSession(user: any, token: string): void {
    this.user.set(user);
    this.token.set(token);
    localStorage.setItem('sma_user', JSON.stringify(user));
    localStorage.setItem('sma_token', token);
    if (user?.email) {
      this.bookingForm.customerEmail = user.email;
    }
  }

  logout(): void {
    this.user.set(null);
    this.token.set(null);
    localStorage.removeItem('sma_user');
    localStorage.removeItem('sma_token');
  }

  openBooking(tour: Tour): void {
    this.clearAlerts();
    this.bookingQuantity.set(2);
    this.selectedTour.set(tour);
    if (this.user()?.email && !this.bookingForm.customerEmail) {
      this.bookingForm.customerEmail = this.user().email;
    }
  }

  submitOrder(): void {
    const tour = this.selectedTour();
    if (!tour) return;
    if (!this.bookingForm.customerEmail) {
      this.errorMsg.set('Ingresa un correo electrónico para recibir tu confirmación.');
      return;
    }

    this.clearAlerts();
    this.loading.set(true);

    const qty = Math.max(1, Number(this.bookingQuantity()) || 1);
    const isoDate = new Date(this.bookingForm.tourDate).toISOString();
    const payload = {
      customerEmail: this.bookingForm.customerEmail,
      tourDate: isoDate,
      notes: this.bookingForm.notes || 'Sin notas adicionales',
      item: [{ productId: tour.id, quantity: qty }],
    };

    this.api.createOrder(payload).subscribe({
      next: (res) => {
        this.loading.set(false);
        const orderId = res.order.id;
        const updated = [orderId, ...this.recentOrderIds().filter((id) => id !== orderId)];
        this.recentOrderIds.set(updated);
        localStorage.setItem('sma_orders', JSON.stringify(updated));
        this.lookupOrderId = orderId;

        if (res.paymentSession?.url) {
          window.open(res.paymentSession.url, '_blank');
          this.selectedTour.set(null);
          this.activeTab.set('orders');
          this.successMsg.set(
            `Orden ${orderId} creada. Se abrió Stripe Checkout en una nueva pestaña; cuando pagues, presiona "Actualizar Estado".`
          );
          this.checkOrderStatus(orderId);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(this.extractError(err, 'Error al generar la reservación.'));
      },
    });
  }

  checkOrderStatus(id?: string): void {
    const targetId = (id || this.lookupOrderId).trim();
    if (!targetId) return;
    this.lookupOrderId = targetId;
    this.clearAlerts();
    this.loading.set(true);

    this.api.getOrderById(targetId).subscribe({
      next: (order) => {
        this.loading.set(false);
        this.trackedOrder.set(order);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(this.extractError(err, 'No se encontró esa orden.'));
      },
    });
  }

  private clearAlerts(): void {
    this.errorMsg.set(null);
    this.successMsg.set(null);
  }

  private extractError(err: any, fallback: string): string {
    const msg = err?.error?.message;
    if (Array.isArray(msg)) return msg.join(' · ');
    if (typeof msg === 'string') return msg;
    return fallback;
  }
}