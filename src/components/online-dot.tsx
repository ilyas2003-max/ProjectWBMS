export const OnlineDot = ({ online }: { online: boolean }) => (
  <span className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${online ? 'text-green-700' : 'text-gray-500'}`}>
    <span aria-hidden className={`size-2 rounded-full ${online ? 'bg-green-500' : 'bg-gray-300'}`} />{online ? 'Online' : 'Offline'}
  </span>
);
