import React from 'react';

export function EmptyState({
  icon: Icon,
  title,
  description,
  imageSrc = null,
  imageAlt = '',
  actions = null,
}) {
  return (
    <div className="surface-card p-8 sm:p-12 text-center flex flex-col items-center justify-center animate-fade-in">
      {imageSrc ? (
        <div className="relative w-44 h-28 rounded-xl overflow-hidden border border-slate-700/70 mb-5 shadow-md">
          <img
            src={imageSrc}
            alt={imageAlt}
            width={176}
            height={112}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1020]/85 via-transparent to-transparent" />
          <span className="absolute bottom-1.5 left-2 right-2 text-[10px] font-medium text-slate-300 truncate">
            Illustrative category preview
          </span>
        </div>
      ) : (
        Icon && (
          <div className="w-12 h-12 rounded-2xl bg-[#192438] border border-slate-700/80 flex items-center justify-center text-[#54D6C7] mb-4">
            <Icon className="w-5 h-5" aria-hidden="true" />
          </div>
        )
      )}

      <h2 className="text-base font-semibold text-[#F5F7FB]">{title}</h2>
      <p className="text-xs sm:text-sm text-slate-400 mt-1.5 max-w-md leading-relaxed">
        {description}
      </p>
      {actions && <div className="mt-5 flex flex-wrap justify-center gap-2.5">{actions}</div>}
    </div>
  );
}
