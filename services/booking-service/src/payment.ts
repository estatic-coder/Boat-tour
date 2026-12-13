import { createHash } from 'node:crypto';
export interface PaymentProvider {
  capture(key: string, amount: number, method: 'MOCK_UPI' | 'MOCK_CARD'): string;
  refund(key: string, amount: number): string;
}

// Stateless mock. The booking transaction stores the unique key and response.
export class MockProvider implements PaymentProvider {
  constructor(private readonly fail: (key: string) => boolean = () => false) {}
  private reference(operation: string, key: string, amount: number) {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('INVALID_AMOUNT');
    if (this.fail(key)) throw new Error('PAYMENT_FAILED');
    return createHash('sha256')
      .update(JSON.stringify([operation, key, amount]))
      .digest('hex');
  }
  capture(key: string, amount: number, method: 'MOCK_UPI' | 'MOCK_CARD') {
    return this.reference(method, key, amount);
  }
  refund(key: string, amount: number) {
    return this.reference('REFUND', key, amount);
  }
}
