import React from 'react';

export function CardGridSkeleton({ count = 3 }) {
  return (
    <div
      role="status"
      aria-label="Loading cards"
      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5"
    >
      <span className="sr-only">Loading content...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="surface-card p-5 space-y-4 animate-pulse"
        >
          <div className="flex justify-between">
            <div className="h-5 w-20 rounded-full bg-slate-800" />
            <div className="h-5 w-24 rounded-full bg-slate-800" />
          </div>
          <div className="h-5 w-3/4 rounded bg-slate-800" />
          <div className="space-y-2">
            <div className="h-3 w-full rounded bg-slate-800/80" />
            <div className="h-3 w-5/6 rounded bg-slate-800/80" />
          </div>
          <div className="h-16 rounded-xl bg-slate-800/70" />
          <div className="h-9 rounded-xl bg-slate-800" />
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ count = 3 }) {
  return (
    <div role="status" aria-label="Loading section" className="space-y-3">
      <span className="sr-only">Loading content...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="surface-card h-24 animate-pulse"
        />
      ))}
    </div>
  );
}
