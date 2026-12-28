export type RiskLevel = "LOW" | "MEDIUM" | "ELEVATED";

export interface RiskSignal {
  code: string;
  message: string;
}

export interface PaymentIntelligence {
  riskLevel: RiskLevel;
  signals: RiskSignal[];
  recommendedActions: string[];
  explanation: string;
  source: "deterministic";
}

export interface IntelligenceInput {
  paymentId: string;
  checkoutId: string;
  method: string;
  amountPaise: number;
  status: string;
  authAttempts: number;
  failureCode: string | null;
  checkoutPaid: boolean;
  priorAttemptsOnCheckout: number;
  challengeType: "OTP" | "MPIN" | null;
}