const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export const brlText = (value: number | null | undefined) =>
  value == null ? "—" : brl.format(value);

export const signedBrl = (value: number) => {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${brl.format(Math.abs(value))}`;
};

export const pctText = (value: number | null | undefined) => {
  if (value == null) return "—";
  const formatted = value.toLocaleString("pt-BR", {
    maximumFractionDigits: 2,
  });
  return `${value > 0 ? "+" : ""}${formatted}%`;
};

export const discountText = (value: number | null | undefined) => {
  if (value == null) return "—";
  return `${value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
};

export const dateText = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const [year, month, day] = iso.slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : "—";
};

export const dateTimeText = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};
