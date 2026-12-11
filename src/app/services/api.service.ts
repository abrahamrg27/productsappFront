import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface Tour {
  id: number;
  name: string;
  price: number;
  description?: string;
  duration?: string;
  location?: string;
  available?: boolean;
}

export interface OrderResponse {
  order: {
    id: string;
    totalAmount: number;
    totalItem: number;
    status: string;
    paid: boolean;
    paidAt: string | null;
    stripePaymentId: string | null;
    tourDate: string;
    notes: string;
    customerEmail: string;
    createdAt: string;
  };
  paymentSession: {
    succes_url: string;
    cancel_url: string;
    url: string;
  };
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private readonly baseUrl = 'http://localhost:3000';

  register(payload: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    role?: string;
  }): Observable<any> {
    return this.http.post(`${this.baseUrl}/auth/register`, payload);
  }

  login(payload: { email: string; password: string }): Observable<any> {
    return this.http.post(`${this.baseUrl}/auth/login`, payload);
  }

  verifyToken(token: string): Observable<any> {
    const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
    return this.http.get(`${this.baseUrl}/auth/verify`, { headers });
  }

  getTours(): Observable<any> {
    return this.http.get(`${this.baseUrl}/tours?page=1&limit=50`);
  }

  createOrder(payload: {
    customerEmail: string;
    tourDate: string;
    notes: string;
    item: { productId: number; quantity: number }[];
  }): Observable<OrderResponse> {
    return this.http.post<OrderResponse>(`${this.baseUrl}/orders`, payload);
  }

  getOrderById(id: string): Observable<any> {
    return this.http.get(`${this.baseUrl}/orders/${id}/id`);
  }
}