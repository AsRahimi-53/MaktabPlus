import React, { useState } from 'react';
import { getInitials, isRenderablePhotoSrc } from '../../utils/photo';

interface AvatarThumbProps {
  src?: string | null;
  firstName: string;
  fatherName?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const AvatarThumb: React.FC<AvatarThumbProps> = ({
  src,
  firstName,
  fatherName,
  size = 'sm',
}) => {
  const [errored, setErrored] = useState(false);

  const dims =
    size === 'lg'
      ? 'w-14 h-14 text-base'
      : size === 'md'
        ? 'w-10 h-10 text-xs'
        : 'w-8 h-8 text-[11px]';

  const valid = isRenderablePhotoSrc(src) && !errored;
  const fullName = [firstName, fatherName].filter(Boolean).join(' ') || 'Avatar';

  if (valid && src) {
    return (
      <img
        src={src}
        alt={fullName}
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className={`${dims} rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0`}
      />
    );
  }

  return (
    <div
      aria-label={fullName}
      className={`${dims} rounded-lg border border-teal-200/80 bg-teal-50 text-teal-800 font-semibold flex items-center justify-center shrink-0 select-none`}
    >
      {getInitials(firstName, fatherName)}
    </div>
  );
};
