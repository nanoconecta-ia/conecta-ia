import {test} from "node:test";
import assert from "node:assert/strict";
import {logoMontadoraMobis} from "./logoMontadoraMobis.ts";
test("cada linha recebe somente o logo aprovado da própria montadora",()=>{
 const logos={Hyundai:"https://exemplo.invalid/hr.png",Kia:"https://exemplo.invalid/kia.png",Mitsubishi:"https://exemplo.invalid/l200.png"};
 assert.deepEqual(logoMontadoraMobis("Hyundai HR",logos),{nome:"Hyundai",url:logos.Hyundai});
 assert.deepEqual(logoMontadoraMobis("Kia Bongo K2500",logos),{nome:"Kia",url:logos.Kia});
 assert.deepEqual(logoMontadoraMobis("Mitsubishi L200",logos),{nome:"Mitsubishi",url:logos.Mitsubishi});
 assert.equal(logoMontadoraMobis("Motor D4CB",logos),null);
 assert.equal(logoMontadoraMobis("Hyundai HR Kia",logos),null);
});
test("ausência, URL inválida ou identidade ambígua nunca cria logo",()=>{
 assert.deepEqual(logoMontadoraMobis("HR",{}),{nome:"Hyundai",url:null});
 assert.deepEqual(logoMontadoraMobis("HR",{Hyundai:"http://exemplo.invalid/hr.png"}),{nome:"Hyundai",url:null});
 assert.deepEqual(logoMontadoraMobis("HR",{Hyundai:"https://exemplo.invalid/hr.png",hyundai:"https://exemplo.invalid/outro.png"}),{nome:"Hyundai",url:null});
 assert.deepEqual(logoMontadoraMobis("HR",{Kia:"https://exemplo.invalid/kia.png"}),{nome:"Hyundai",url:null});
});
