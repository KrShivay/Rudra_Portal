const bankAccount = {
  kind: "payout",
  mode: "imps",
};
const aepsCapture = {
  pidData: '<PidData><Resp errCode="0" qScore="80"/><Data>fictional-pid-data</Data></PidData>',
  deviceInfo: {
    dpId: "fictional-provider",
    rdsId: "fictional-rd",
    mi: "fictional-model",
    dc: "fictional-device",
  },
};

export const services = ["recharge", "bbps", "bc", "settlement", "aeps"];

export function preparePayment(service, agent, read, post) {
  switch (service) {
    case "recharge":
      return {
        amount: 19900,
        details: {
          kind: "prepaid",
          operatorCode: "FICTIONAL",
          circleCode: "DL",
          number: agent.mobile,
        },
      };
    case "bbps": {
      const bill = { billerId: "cedar-power", params: { accountNumber: "88" + agent.mobile } };
      const { amount, fetchRef } = post("/portal/bbps/v1/bills/fetch", bill);
      const details = { ...bill, fetchRef };
      const { total, quoteRef } = post("/portal/bbps/v1/payments/quote", {
        ...details,
        billAmount: amount,
      });
      return { amount: total, details: { ...details, quoteRef } };
    }
    case "bc": {
      const senderMobile = agent.mobile;
      agent.beneficiaryId ??= post("/portal/dmt/v1/senders/beneficiaries/lookup", {
        mobile: senderMobile,
      }).items[0].id;
      const transfer = { kind: "transfer", senderMobile, mode: "imps" };
      const { total, quoteRef } = post("/portal/dmt/v1/quote", { ...transfer, amount: 10000 });
      return {
        amount: total,
        details: { ...transfer, beneficiaryId: agent.beneficiaryId, quoteRef },
      };
    }
    case "settlement": {
      agent.accountId ??= read("/portal/settlement/v1/accounts").items.find(
        (item) => item.status === "active",
      ).id;
      const payout = { ...bankAccount, accountId: agent.accountId };
      const { total, quoteRef } = post("/portal/settlement/v1/quote", { ...payout, amount: 10000 });
      return { amount: total, details: { ...payout, quoteRef } };
    }
    case "aeps": {
      if (!agent.aepsValidUntil || Date.now() >= agent.aepsValidUntil) {
        const { validUntil } = post("/portal/aeps/v1/authenticate", aepsCapture);
        agent.aepsValidUntil = Date.parse(validUntil);
      }
      return {
        amount: 10000,
        details: {
          ...aepsCapture,
          kind: "withdrawal",
          aadhaar: "234567890124",
          iin: "900001",
          customerMobile: agent.mobile,
          consent: true,
        },
      };
    }
  }
}
