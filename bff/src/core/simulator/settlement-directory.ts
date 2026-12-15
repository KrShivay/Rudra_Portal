import { lookupIfsc } from "./bc.js";

const branches = [
  { bankId: "FICT", stateId: "DELHI", districtId: "NEW_DELHI", ifsc: "FICT0000001" },
  { bankId: "FICT", stateId: "MAHARASHTRA", districtId: "MUMBAI", ifsc: "FICT0000002" },
  { bankId: "SAMP", stateId: "DELHI", districtId: "CENTRAL_DELHI", ifsc: "SAMP0000001" },
  { bankId: "DEMO", stateId: "MAHARASHTRA", districtId: "PUNE", ifsc: "DEMO0000001" },
];
const labels = {
  DELHI: "Delhi",
  MAHARASHTRA: "Maharashtra",
  NEW_DELHI: "New Delhi",
  CENTRAL_DELHI: "Central Delhi",
  MUMBAI: "Mumbai",
  PUNE: "Pune",
};
const choices = (entries: { id: string; name: string }[]) => ({
  items: [...new Map(entries.map((entry) => [entry.id, entry])).values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  ),
});
const place = (id: string) => ({ id, name: labels[id as keyof typeof labels] });

export const settlementDirectory = {
  banks: () =>
    choices(branches.map(({ bankId, ifsc }) => ({ id: bankId, name: lookupIfsc(ifsc).bank }))),
  states: (bankId: string) =>
    choices(branches.filter((row) => row.bankId === bankId).map((row) => place(row.stateId))),
  districts: (bankId: string, stateId: string) =>
    choices(
      branches
        .filter((row) => row.bankId === bankId && row.stateId === stateId)
        .map((row) => place(row.districtId)),
    ),
  branches: (bankId: string, stateId: string, districtId: string) => ({
    items: branches
      .filter(
        (row) => row.bankId === bankId && row.stateId === stateId && row.districtId === districtId,
      )
      .map(({ ifsc }) => ({ id: ifsc, ifsc, name: lookupIfsc(ifsc).branch })),
  }),
};
