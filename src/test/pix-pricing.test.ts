import { describe, expect, it } from "vitest";
import { cartQuote, repriceOrder, quoteMatches, type TrustedCatalogLine } from "../features/checkout/pricing";
import { createOrderPayload } from "../features/checkout/checkoutService";
import type { Product, CartItem, CustomerData } from "../features/catalog/types";
const product = (id: string, price: number, eligible: boolean): Product => ({
  id, slug:id, name:id, price, pixBulkEligible: eligible, variants: [], images:[], options:[], keywords:[],
  category:"porta-canetas", shortDescription:"",description:"", isActive:true,isFeatured:false,createdAt:""
});
const item = (p: Product, quantity: number, variantId?: string): CartItem =>
  ({key:p.id, product:p,quantity,variantId,selectedOptions:{}});
const a=product("rosa",79.99,true), b=product("azul",99.99,true), other=product("luxo",125,false);
const customer: CustomerData={name:"Teste",whatsapp:"",city:"",state:"",cep:"",address:"",number:"",complement:""};
const trusted = (...products: Product[]): TrustedCatalogLine[] => products.map(p=>({
  productId:p.id,name:p.name,price:p.price,pixBulkEligible:p.pixBulkEligible===true,
  variants:p.variants.map(v=>({...v,color:v.color??null,pixBulkEligible:v.pixBulkEligible===true,isActive:true}))
}));
describe("preço promocional exclusivo Pix RF",()=>{
  it("mantém preço de 1 ou 2 peças e qualquer quantidade no checkout normal",()=>{
    expect(cartQuote([item(a,2)],"pix").subtotal).toBe(159.98);
    expect(cartQuote([item(a,3)],"checkout_pro").subtotal).toBe(239.97);
  });
  it("soma cores e profissões tradicionais participantes; não altera produtos excluídos",()=>{
    const quote=cartQuote([item(a,1),item(b,2),item(other,1)],"pix");
    expect(quote.subtotal).toBe(320);
    expect(quote.lines.map(l=>l.unitPrice)).toEqual([65,65,125]);
    expect(cartQuote([item(a,2),item(other,10)],"pix").applies).toBe(false);
  });
  it("não promove variante não habilitada nem eleva preço abaixo de 65",()=>{
    const p={...a,variants:[{id:"kit",name:"com caixa",price:100,pixBulkEligible:false}]};
    expect(cartQuote([item(p,3,"kit")],"pix").applies).toBe(false);
    expect(cartQuote([item(product("barato",49,true),3)],"pix").subtotal).toBe(147);
  });
  it("recalcula no servidor com catálogo atual; rejeita preço forjado",()=>{
    const cart=[item(a,1),item(b,2),item(other,1)];
    const order=createOrderPayload(customer,cart,"","order-1","pix");
    const actual=repriceOrder(order,trusted(a,b,other),"pix");
    expect(quoteMatches(order,actual)).toBe(true);
    expect(actual.subtotal).toBe(320);
    expect(quoteMatches({...order,subtotal:1},actual)).toBe(false);
    expect(repriceOrder(order,trusted(a,b,other),"checkout_pro").subtotal).toBe(404.97);
  });
  it("exige UUID da variante ativa; não confia no preço/nome enviados",()=>{
    const p={...a,variants:[{id:"rosa",name:"Rosa",price:99.99,pixBulkEligible:true}]};
    const order=createOrderPayload(customer,[item(p,3,"rosa")],"","order-2","pix");
    const actual=repriceOrder(order,trusted(p),"pix");
    expect(actual.items[0]!.unitPrice).toBe(65);
    expect(actual.items[0]!.selectedOptions["Variação"]).toBe("Rosa");
    expect(()=>repriceOrder({...order,items:[{...order.items[0]!,variantId:"inventada"}]},trusted(p),"pix")).toThrow();
    const inactive=trusted(p);inactive[0]!.variants[0]!.isActive=false;
    expect(()=>repriceOrder(order,inactive,"pix")).toThrow();
  });
});
