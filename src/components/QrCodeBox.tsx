import QRCode from 'qrcode';
import { useEffect, useState } from 'react';

interface QrCodeBoxProps {
  value: string;
  size?: number;
}

export function QrCodeBox({ value, size = 160 }: QrCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size,
      margin: 1,
      color: {
        dark: '#06483B',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-xl border border-[#E2DCCB] dark:border-[#2D4B41] bg-[#F4F0E3] dark:bg-[#182B25] text-xs text-[#4C5D57] dark:text-[#B5C7C0]"
      >
        Generating QR…
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={`Coupon QR code for ${value}`}
      width={size}
      height={size}
      className="rounded-xl border border-[#E2DCCB] dark:border-[#2D4B41] bg-white p-2"
    />
  );
}
