export const PageHeader = ({ title, subtitle, actions }) => (
  <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-8">
    <div>
      <h1 className="font-heading text-3xl md:text-4xl font-semibold text-zinc-950 tracking-tight" data-testid="page-title">
        {title}
      </h1>
      {subtitle && <p className="text-zinc-500 mt-1">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);
