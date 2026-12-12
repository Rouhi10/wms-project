import apiClient from '../api/client';

const cleanParams = (params = {}) => {
  const out = {};
  Object.entries(params).forEach(([k, v]) => {
    if (v !== '' && v !== null && v !== undefined) {
      out[k] = v;
    }
  });
  return out;
};

export const reportsApi = {
  getDashboard: () => apiClient.get('/reports/dashboard/').then((res) => res.data),
  getCardex: (params = {}) =>
    apiClient.get('/reports/cardex/', { params: cleanParams(params) }).then((res) => res.data),
  getPriceHistory: (params = {}) =>
    apiClient.get('/reports/price-history/', { params: cleanParams(params) }).then((res) => res.data),
  getLowStock: (params = {}) =>
    apiClient.get('/reports/low-stock/', { params: cleanParams(params) }).then((res) => res.data),
  getPartyBalances: (params = {}) =>
    apiClient.get('/reports/party-balances/', { params: cleanParams(params) }).then((res) => res.data),
  getAuditLogs: (params = {}) =>
    apiClient.get('/audit-logs/', { params: cleanParams(params) }).then((res) => res.data),
};
