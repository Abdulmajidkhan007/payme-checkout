export const PaymeErrorCode = {
  InvalidAuthorization: -32504,
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  InternalError: -32400,
  InvalidAmount: -31001,
  TransactionNotFound: -31003,
  CannotCancel: -31007,
  CannotPerform: -31008,
  OrderNotFound: -31050,
  OrderNotPayable: -31051,
  OrderBusy: -31052,
} as const;

export type PaymeErrorCode = (typeof PaymeErrorCode)[keyof typeof PaymeErrorCode];

export interface LocalizedMessage {
  ru: string;
  uz: string;
  en: string;
}

const messages: Record<PaymeErrorCode, LocalizedMessage> = {
  [PaymeErrorCode.InvalidAuthorization]: {
    ru: "Недостаточно привилегий для выполнения метода",
    uz: "Usulni bajarish uchun yetarli huquq yo'q",
    en: "Insufficient privileges to perform this method",
  },
  [PaymeErrorCode.ParseError]: { ru: "Ошибка парсинга JSON", uz: "JSON xatosi", en: "JSON parse error" },
  [PaymeErrorCode.InvalidRequest]: {
    ru: "Неверный запрос",
    uz: "Noto'g'ri so'rov",
    en: "Invalid request",
  },
  [PaymeErrorCode.MethodNotFound]: {
    ru: "Метод не найден",
    uz: "Usul topilmadi",
    en: "Method not found",
  },
  [PaymeErrorCode.InvalidParams]: {
    ru: "Неверные параметры",
    uz: "Noto'g'ri parametrlar",
    en: "Invalid params",
  },
  [PaymeErrorCode.InternalError]: {
    ru: "Внутренняя ошибка",
    uz: "Ichki xatolik",
    en: "Internal error",
  },
  [PaymeErrorCode.InvalidAmount]: {
    ru: "Неверная сумма",
    uz: "Noto'g'ri summa",
    en: "Invalid amount",
  },
  [PaymeErrorCode.TransactionNotFound]: {
    ru: "Транзакция не найдена",
    uz: "Tranzaksiya topilmadi",
    en: "Transaction not found",
  },
  [PaymeErrorCode.CannotCancel]: {
    ru: "Невозможно отменить транзакцию",
    uz: "Tranzaksiyani bekor qilib bo'lmaydi",
    en: "Transaction cannot be cancelled",
  },
  [PaymeErrorCode.CannotPerform]: {
    ru: "Невозможно выполнить операцию",
    uz: "Amalni bajarib bo'lmaydi",
    en: "Operation cannot be performed",
  },
  [PaymeErrorCode.OrderNotFound]: {
    ru: "Заказ не найден",
    uz: "Buyurtma topilmadi",
    en: "Order not found",
  },
  [PaymeErrorCode.OrderNotPayable]: {
    ru: "Заказ недоступен для оплаты",
    uz: "Buyurtmani to'lab bo'lmaydi",
    en: "Order is not payable",
  },
  [PaymeErrorCode.OrderBusy]: {
    ru: "Для заказа уже есть активная транзакция",
    uz: "Buyurtma uchun faol tranzaksiya mavjud",
    en: "Order already has an active transaction",
  },
};

/** An error that maps 1:1 onto a Payme JSON-RPC error object. */
export class PaymeError extends Error {
  readonly code: PaymeErrorCode;
  readonly data: string | undefined;

  constructor(code: PaymeErrorCode, data?: string) {
    super(messages[code].en);
    this.name = "PaymeError";
    this.code = code;
    this.data = data;
  }

  toJSON(): { code: number; message: LocalizedMessage; data?: string } {
    return {
      code: this.code,
      message: messages[this.code],
      ...(this.data === undefined ? {} : { data: this.data }),
    };
  }
}
