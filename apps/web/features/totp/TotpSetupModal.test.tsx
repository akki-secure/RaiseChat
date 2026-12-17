import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const get = vi.fn();
const post = vi.fn();
vi.mock('@/lib/api', () => ({
  api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) },
}));

import TotpSetupModal from './TotpSetupModal';

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

describe('TotpSetupModal の✕（閉じる）', () => {
  it('通常の画面（QRコード表示中）では✕が1つだけあり、押すと onClose が呼ばれる', async () => {
    get.mockResolvedValue({ qrDataURL: 'data:image/png;base64,AAAA', secret: 's' });
    const onClose = vi.fn();
    render(<TotpSetupModal onClose={onClose} onEnabled={vi.fn()} />);
    await screen.findByAltText('TOTP QR Code');
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('完了画面では「閉じる」が2つ（✕と下のボタン）あり、どちらも onClose を呼ぶ', async () => {
    get.mockResolvedValue({ qrDataURL: 'data:image/png;base64,AAAA', secret: 's' });
    post.mockResolvedValue({});
    const onClose = vi.fn();
    render(<TotpSetupModal onClose={onClose} onEnabled={vi.fn()} />);
    await screen.findByAltText('TOTP QR Code');
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: '有効にする' }));
    await screen.findByText('2段階認証を有効にしました');
    const buttons = screen.getAllByRole('button', { name: '閉じる' });
    expect(buttons).toHaveLength(2);
    buttons.forEach((b) => fireEvent.click(b));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('QRコードを取得できないエラー画面でも✕が表示され、押すと onClose が呼ばれる', async () => {
    get.mockRejectedValue(new Error('取得に失敗しました'));
    const onClose = vi.fn();
    render(<TotpSetupModal onClose={onClose} onEnabled={vi.fn()} />);
    await screen.findByText('取得に失敗しました');
    const buttons = screen.getAllByRole('button', { name: '閉じる' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
