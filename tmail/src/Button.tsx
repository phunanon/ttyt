import { ButtonHTMLAttributes } from 'preact';
import { useState } from 'preact/hooks';

type Props = Omit<ButtonHTMLAttributes, 'onClick'> & {
  onClick: (e: Event) => unknown;
};

export const Button = ({ onClick, class: className, ...props }: Props) => {
  const [busy, setBusy] = useState(false);
  const handleClick = async (e: Event) => {
    setBusy(true);
    try {
      await onClick(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      {...props}
      class={busy ? `${className ?? ''} busy` : className}
      disabled={busy}
      onClick={handleClick}
    />
  );
};
