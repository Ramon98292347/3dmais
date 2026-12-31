import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckoutForm } from "../features/checkout/CheckoutForm";
const {createPayment, cart} = vi.hoisted(()=>({
  createPayment:vi.fn().mockResolvedValue({success:false,error:"payment_unavailable"}),
  cart:{ subtotal:239.97, items:[{key:"p",quantity:3,selectedOptions:{},product:{id:"p",name:"Tradicional",price:79.99,pixBulkEligible:true,variants:[],options:[]}}] }
}));
vi.mock("../features/cart/CartProvider",()=>({useCart:()=>cart}));
vi.mock("@tanstack/react-start",async importOriginal=>({...await importOriginal<object>(),useServerFn:()=>createPayment}));
afterEach(()=>{cleanup();createPayment.mockClear();});
describe("revisão do pedido",()=>{
  it("mostra preço normal e envia preço Pix somente após escolha explícita", async()=>{
    render(<CheckoutForm onBack={()=>{}} onClose={()=>{}} />);
    fireEvent.change(screen.getByLabelText(/WhatsApp/),{target:{value:"27999990000"}});
    fireEvent.change(screen.getByLabelText(/Nome completo/),{target:{value:"Pessoa Teste"}});
    fireEvent.change(screen.getByLabelText(/Cidade/),{target:{value:"Cariacica"}});
    fireEvent.change(screen.getByLabelText(/Estado/),{target:{value:"ES"}});
    fireEvent.click(screen.getByRole("button",{name:/Revisar pedido/}));
    expect(screen.getByRole("radio",{name:/Mercado Pago/})).toBeChecked();
    expect(screen.getAllByText(/239,97/)).toHaveLength(2);
    fireEvent.click(screen.getByRole("radio",{name:/Pix/}));
    expect(screen.getAllByText(/195,00/)).toHaveLength(2);
    fireEvent.change(screen.getByLabelText(/E-mail para pagamento/),{target:{value:"teste@example.com"}});
    fireEvent.change(screen.getByLabelText("CPF"),{target:{value:"00000000000"}});
    fireEvent.click(screen.getByRole("button",{name:/Gerar Pix/}));
    await waitFor(()=>expect(createPayment).toHaveBeenCalledWith({data:expect.objectContaining({
      method:"pix",order:expect.objectContaining({subtotal:195,items:[expect.objectContaining({quantity:3,unitPrice:65,subtotal:195})]})
    })}));
  });
});
