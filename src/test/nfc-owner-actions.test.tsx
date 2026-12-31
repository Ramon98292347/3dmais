import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const { auth, save, search, page } = vi.hoisted(()=>({
 auth:vi.fn(), save:vi.fn(), search:{secao:"privacidade",ativar:false},
 page:{id:"demo",codigo_publico:"RFDEMO",produto_slug:null,nome_exibicao:"Homenagem",mensagem:"",dados:"",foto_capa_url:null,video_url:null,status:"ativo",privacidade:"publico",possuiSenha:false,possuiMidiaLegada:false,medias:[]}
}));
vi.mock("@tanstack/react-router",()=>({
 createFileRoute:()=>()=>({useParams:()=>({codigo:"RFDEMO"}),useSearch:()=>search}),
 Link:({children,to,params,search,...props}:any)=><a href={to.replace("$codigo",params?.codigo??"")+(search?.secao?"?secao="+search.secao+(search.ativar?"&ativar=true":""):"")} {...props}>{children}</a>,
 Outlet:()=>null,useRouterState:()=>"/p/RFDEMO"
}));
vi.mock("@/features/nfc/nfc.functions",()=>({
 getPublicNfcPage:vi.fn(), claimNfcOwner:vi.fn(), validateNfcEditor:auth, updateNfcPage:save, addNfcMedia:vi.fn(), createNfcMediaUpload:vi.fn(), removeNfcMedia:vi.fn()
}));
import { OwnerActions } from "../routes/p.$codigo";
import { EditNfcPage, validateNfcEditorSearch } from "../routes/p.$codigo.editar";
afterEach(()=>{cleanup();vi.resetAllMocks()});
describe("Ações no link individual NFC",()=>{
 it("mostra atalhos no link, com ativação quando necessário",()=>{
  render(<OwnerActions codigo="RFDEMO" ativar/>);
  expect(screen.getByRole("link",{name:/Cadastrar fotos e vídeos/})).toHaveAttribute("href","/p/RFDEMO/editar?secao=midias&ativar=true");
  expect(screen.getByRole("link",{name:/Privacidade e senha/})).toHaveAttribute("href","/p/RFDEMO/editar?secao=privacidade&ativar=true");
  expect(validateNfcEditorSearch({secao:"admin",ativar:"false"})).toEqual({secao:undefined,ativar:undefined});
 });
 it("exige senha de edição antes de exibir controles e exige senha de visualização na publicação privada",async()=>{
  auth.mockResolvedValueOnce(null).mockResolvedValue(page);save.mockResolvedValue(true);
  render(<EditNfcPage/>);
  expect(screen.queryByRole("radio",{name:/Privada/})).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Senha ou código de edição/),{target:{value:"SenhaErrada"}});
  fireEvent.click(screen.getByRole("button",{name:/Entrar para editar/}));
  await screen.findByRole("alert");
  expect(screen.queryByRole("radio",{name:/Privada/})).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Senha ou código de edição/),{target:{value:"Editar2027"}});
  fireEvent.click(screen.getByRole("button",{name:/Entrar para editar/}));
  const privateOption=await screen.findByRole("radio",{name:/Privada/});
  expect(privateOption).toBeChecked();
  const viewPassword=screen.getByLabelText(/Cadastrar senha de visualização/);
  expect(viewPassword).toBeRequired();
  expect(screen.getByLabelText(/Selecionar fotos ou vídeos/)).toBeDisabled();
  fireEvent.change(viewPassword,{target:{value:"Visualizar2027"}});
  fireEvent.click(screen.getByRole("button",{name:/Salvar página/}));
  await waitFor(()=>expect(save).toHaveBeenCalledWith({data:expect.objectContaining({codigo:"RFDEMO",codigoEdicao:"Editar2027",privacidade:"privado",senhaVisualizacao:"Visualizar2027",status:"ativo"})}));
 });
});
