import React from 'react';

interface YardPlugLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  tone?: 'dark' | 'light';
}

export const YardPlugLogo: React.FC<YardPlugLogoProps> = ({
  size = 'md',
  showWordmark = true,
  tone = 'dark',
}) => {
  const dim = size === 'sm' ? 28 : size === 'lg' ? 40 : 32;
  const textClass =
    size === 'sm' ? 'text-[17px]' : size === 'lg' ? 'text-2xl' : 'text-[19px]';
  const wordColor = tone === 'light' ? 'text-white' : 'text-[#172C35]';

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 select-none">
      <svg
        width={dim}
        height={dim}
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="40" height="40" rx="11" fill="#2457D6" />
        <path
          d="M11.5 11.5L20 21.5L28.5 11.5"
          stroke="#FFFFFF"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 21.5V29.5"
          stroke="#FFFFFF"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <circle cx="28.5" cy="11.5" r="2.6" fill="#B8E34A" />
        <circle cx="20" cy="29.5" r="2" fill="#B8E34A" />
      </svg>
      {showWordmark && (
        <span
          className={`font-[var(--font-display)] font-extrabold tracking-tight leading-none ${textClass} ${wordColor}`}
        >
          Yard<span className={tone === 'light' ? 'text-[#B8E34A]' : 'text-[#2457D6]'}>Plug</span>
        </span>
      )}
    </span>
  );
};
