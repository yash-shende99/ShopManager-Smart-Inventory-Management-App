import PropTypes from 'prop-types';
import { createContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';

export const StoreContext = createContext();
const backend_url = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

const StoreContextProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [customerData, setCustomerData] = useState([]);
  const [bill, setBill] = useState([]);

  const load = useCallback(async (path, setData) => {
    if (!token) return;
    try {
      const { data } = await axios.get(backend_url + path, { headers: { Authorization: token } });
      if (token === localStorage.getItem('token')) setData(data);
    } catch (error) {
      console.error('Unable to load store data', error.response?.status);
    }
  }, [token]);

  const fetchCustomers = useCallback(() => load('/api/customer/all', setCustomerData), [load]);
  const fetchBill = useCallback(() => load('/api/bill/getbill', setBill), [load]);

  useEffect(() => {
    setCustomerData([]);
    setBill([]);
    fetchCustomers();
    fetchBill();
  }, [fetchCustomers, fetchBill]);

  const updateBill = async ({ billId, deposit }) => {
    const { data } = await axios.put(backend_url + '/api/bill/update/' + billId,
      { history: deposit }, { headers: { Authorization: token } });
    if (token === localStorage.getItem('token')) {
      setBill(previous => previous.map(item => item._id === billId ? data.bill : item));
    }
  };

  const value = {
    fetchCustomers, customerData, setCustomerData, fetchBill, bill,
    updateBill, backend_url, token, setToken
  };
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

StoreContextProvider.propTypes = { children: PropTypes.node };
export default StoreContextProvider;
