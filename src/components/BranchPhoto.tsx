import { MapPin } from 'lucide-react';
import { useState } from 'react';

interface BranchPhotoProps {
  src: string;
  alt: string;
  title: string;
  area?: string;
  className?: string;
}

export function BranchPhoto({ src, alt, title, area, className = '' }: BranchPhotoProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#EAE5D3] dark:bg-[#182B25] text-[#06483B] dark:text-[#7AE4BF] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <MapPin className="w-7 h-7 mb-2 text-[#06483B]/75 dark:text-[#7AE4BF]/80" aria-hidden="true" />
        <p className="font-semibold text-sm text-[#06483B] dark:text-[#F3EFE3]">{title}</p>
        {area && <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5">{area}</p>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
