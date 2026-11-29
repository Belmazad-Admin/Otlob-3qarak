'use client';
// Password field with an eye button that shows or hides what was typed. Used in the sign-in window, My account and
// the team admin login. The button never submits the form and tells screen readers whether the password is shown.
import {useState,type InputHTMLAttributes} from 'react';
import {Eye,EyeOff} from 'lucide-react';

type Props=Omit<InputHTMLAttributes<HTMLInputElement>,'type'>&{showLabel:string;hideLabel:string};

export default function PasswordInput({showLabel,hideLabel,dir,...input}:Props){
 const [shown,setShown]=useState(false);
 // The wrapper takes the input's direction, so the button sits at the end of the text in Arabic and English pages.
 return <span className="pw-field" dir={dir}>
  <input {...input} dir={dir} type={shown?'text':'password'}/>
  <button type="button" className="pw-toggle" aria-label={shown?hideLabel:showLabel} aria-pressed={shown} title={shown?hideLabel:showLabel}
   onClick={()=>setShown(s=>!s)}>{shown?<EyeOff size={18} aria-hidden="true"/>:<Eye size={18} aria-hidden="true"/>}</button>
 </span>;
}
