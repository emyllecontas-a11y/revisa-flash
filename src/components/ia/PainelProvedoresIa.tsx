import React, { useState, useEffect } from 'react';
import { toast } from "sonner";
import {
  buscarEstado, ativar, desativar, desbloquear
} from "@/services/iaAdmin";
import { getClerkToken } from "@/lib/supabaseClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2 } from "lucide-react";

export function PainelProvedoresIa() {
  const [loading, setLoading] = useState(true);
  const [estado, setEstado] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const carregarEstado = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await buscarEstado(getClerkToken);
      setEstado(data);
    } catch (err: any) {
      if (err.message.includes("401") || err.message.includes("403") || err.message.includes("negado")) {
        setError("Sem acesso à administração de IA.");
      } else {
        toast.error(err.message);
        setError("Erro ao carregar.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarEstado();
  }, []);

  if (loading) return <div className="flex justify-center p-8"><Loader2 className="animate-spin" /></div>;
  if (error) return <div className="p-4 text-sm text-destructive">{error}</div>;
  if (!estado) return null;

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Administração de IA</h2>

      <Tabs defaultValue="provedores">
        <TabsList>
          <TabsTrigger value="provedores">Provedores</TabsTrigger>
          <TabsTrigger value="uso">Uso</TabsTrigger>
        </TabsList>

        <TabsContent value="provedores" className="space-y-4">
          {estado.provedores?.map((p: any) => (
            <Card key={p.id}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{p.id}</CardTitle>
                <Badge variant={p.ativo ? "default" : "destructive"}>
                  {p.ativo ? "Ativo" : "Inativo"}
                </Badge>
              </CardHeader>
              <CardContent>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => (p.ativo ? desativar('provedor', p.id, getClerkToken) : ativar('provedor', p.id, getClerkToken)).then(carregarEstado)}>
                    {p.ativo ? "Desativar" : "Ativar"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => desbloquear(p.id, getClerkToken).then(carregarEstado)}>Desbloquear</Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="uso">
          <Card>
            <CardHeader><CardTitle>Estatísticas</CardTitle></CardHeader>
            <CardContent>
              <pre className="text-xs">{JSON.stringify(estado.uso, null, 2)}</pre>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
