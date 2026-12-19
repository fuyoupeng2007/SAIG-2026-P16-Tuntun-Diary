import {money,cents} from './math.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
test('积分显示与录入可逆',()=>{for(let i=1;i<=30000;i++)assert.equal(cents(money(i)),i)})
