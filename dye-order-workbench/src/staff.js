export const staff = {
  '业务跟单员': '林晓',
  '化验室': '陈宁',
  '生产科': '周岚',
  '带布执行': '沈悦',
}

export const workbenchActor = {role:'生产科',name:staff['生产科']}

export function canHandle(actor, department) {
  return actor?.role==='生产科' || actor?.role===department
}
