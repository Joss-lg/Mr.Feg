<?php

namespace Database\Seeders;

use App\Models\Promocion;
use Illuminate\Database\Seeder;

class PromocionesSeeder extends Seeder
{
    public function run(): void
    {
        $items = [
            [
                'datos' => [
                    'nombre'          => 'Martes 3x2 Banderillas Coreanas',
                    'descripcion'     => 'Compra 2 banderillas, lleva 1 de salchicha gratis',
                    'tipo_promocion'  => 'combo',
                    'valor_descuento' => 45,
                    'dias_semana'     => [2],
                    'fecha_inicio'    => '2026-01-01',
                    'fecha_fin'       => '2030-12-31',
                    'esta_activa'     => true,
                ],
                'productos' => [121, 122, 123, 124],
            ],
            [
                'datos' => [
                    'nombre'          => 'Miercoles Papas Gratis',
                    'descripcion'     => 'Consume $249 o mas y lleva papas a la francesa GRATIS',
                    'tipo_promocion'  => 'regalo_por_monto',
                    'valor_descuento' => 249,
                    'dias_semana'     => [3],
                    'fecha_inicio'    => '2026-01-01',
                    'fecha_fin'       => '2030-12-31',
                    'esta_activa'     => true,
                ],
                'productos' => [91],
            ],
            [
                'datos' => [
                    'nombre'          => 'Jueves Adivina el Peso',
                    'descripcion'     => 'Adivina el peso del postre y te lo llevas gratis',
                    'tipo_promocion'  => 'regalo_manual',
                    'valor_descuento' => 0,
                    'dias_semana'     => [4],
                    'fecha_inicio'    => '2026-01-01',
                    'fecha_fin'       => '2030-12-31',
                    'esta_activa'     => true,
                ],
                'productos' => [97, 98, 99, 101],
            ],
            [
                'datos' => [
                    'nombre'          => 'Viernes Combo $199',
                    'descripcion'     => '3 Frappes 500ML + Papas Chica por $199',
                    'tipo_promocion'  => 'combo_fijo',
                    'valor_descuento' => 16,
                    'dias_semana'     => [5],
                    'fecha_inicio'    => '2026-01-01',
                    'fecha_fin'       => '2030-12-31',
                    'esta_activa'     => true,
                ],
                'productos' => [4, 6, 7, 91],
            ],
        ];

        foreach ($items as $item) {
            $promo = Promocion::create($item['datos']);
            $promo->productos()->sync($item['productos']);
            echo 'Creada: ' . $promo->nombre . ' (id=' . $promo->id . ')' . PHP_EOL;
        }
    }
}
