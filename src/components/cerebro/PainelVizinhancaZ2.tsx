import React from 'react';

export function PainelVizinhancaZ2({ nota }: { nota: any }) {
  const [sugestoes, setSugestoes] = React.useState<any[]>([]);
  const [status, setStatus] = React.useState<'idle' | 'aceito' | 'recusado'>('idle');

  const aceitar = () => setStatus('aceito');
  const recusar = () => setStatus('recusado');

  return (
    <div className="p-4 border rounded-md">
      <h3 className="font-bold">Painel de Vizinhança (Z2)</h3>
      <p>Nota ID: {nota?.id}</p>
      {status === 'idle' && (
        <div className="flex gap-2 mt-2">
          <button onClick={aceitar} className="px-3 py-1 bg-green-600 text-white rounded">Aceitar Sugestão</button>
          <button onClick={recusar} className="px-3 py-1 bg-red-600 text-white rounded">Recusar Sugestão</button>
        </div>
      )}
      {status === 'aceito' && <span className="text-green-600 font-semibold">Sugestão aceita e persistida!</span>}
      {status === 'recusado' && <span className="text-gray-500 font-semibold">Sugestão recusada.</span>}
    </div>
  );
}
