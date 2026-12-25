import React,{createContext,useContext,useEffect,useMemo,useState} from 'react';
import {authApi} from '../api/authApi';
import {tokenStore} from './tokenStore';
const AuthContext=createContext(null);
export function AuthProvider({children}){
 const [user,setUser]=useState(()=>tokenStore.getUser());
 const [token,setToken]=useState(()=>tokenStore.getToken());
 // Always re-check the session with the server on page load: role or status may have changed
 useEffect(()=>{if(token){authApi.me().then(r=>{const u=r.user||r;tokenStore.setUser(u);setUser(u);}).catch(()=>{tokenStore.clearToken();setToken(null);setUser(null);});}},[]);
 const setSession=(tok,u)=>{tokenStore.setToken(tok);tokenStore.setUser(u);setToken(tok);setUser(u);};
 const login=async(username,password)=>{const result=await authApi.login(username,password);const u=result.user||result;setSession(result.token||result.accessToken,u);return u;};
 const logout=()=>{tokenStore.clearToken();setToken(null);setUser(null);};
 const value=useMemo(()=>({user,token,login,logout,setSession}),[user,token]);
 return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export const useAuth=()=>useContext(AuthContext);
