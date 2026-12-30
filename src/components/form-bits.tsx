export const FormError = ({ text }: { text?: string }) =>
  (text ? <p role="alert" className="mt-2 text-sm font-medium text-red-600">{text}</p> : null);
