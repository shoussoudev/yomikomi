lorom
!page = $10
!ptr = $12
!wait = $14
!old = $16
!blink = $18
org $00FFC0
db "YOMIKOMI DEMO        "
db $20,$00,$08,$00,$01,$33,$00
org $00FFE4
dw Rti,Rti,Rti,Nmi,Rti,Rti
org $00FFF4
dw Rti,Rti,Rti,Rti,Reset,Rti
macro dma(vaddr,src,size)
  ldx.w #<vaddr> : stx $2116
  ldx.w #<src> : stx $4302
  lda.b #bank(<src>) : sta $4304
  ldx.w #<size> : stx $4305
  lda #$01 : sta $420B
endmacro
org $008000
Reset:
  sei : clc : xce
  rep #$30
  ldx #$1FFF : txs
  lda #$0000 : tcd
  sep #$20
  lda #$8F : sta $2100
  stz $4200 : stz $420B : stz $420C
  ldx #$0000
- stz $2101,x : inx : cpx #$0033 : bne -
  lda #$80 : sta $2115
  lda #$01 : sta $4300
  lda #$18 : sta $4301
  %dma($0000,Chr1,Chr1End-Chr1)
  %dma($2000,Chr3,Chr3End-Chr3)
  %dma($5000,Map1,$0800)
  %dma($5400,Map3,$0800)
  stz $2121
  ldx #$0000
- lda.l Pal3,x : sta $2122 : inx : cpx #$0008 : bne -
  lda #$20 : sta $2121
  ldx #$0000
- lda.l Pal1,x : sta $2122 : inx : cpx #$0020 : bne -
  lda #$09 : sta $2105
  lda #$50 : sta $2107
  lda #$54 : sta $2109
  lda #$00 : sta $210B
  lda #$02 : sta $210C
  lda #$FF : sta $210E : stz $210E
  sta $2112 : stz $2112
  lda #$FF : sta $210E : sta $210E
  sta $2112 : sta $2112
  lda #$05 : sta $212C
  stz !page : stz !page+1
  stz !old : stz !old+1
  jsr Start
  lda #$0F : sta $2100
  lda #$81 : sta $4200
Main:
  wai
  lda !page : xba : lda #$00 : xba
  ldx !ptr
  lda.w $0000,x : cmp #$FF : bne Type
  lda.w $0001,x : cmp #$FF : bne Type
  ; page finished: blink the cursor and wait for A
  inc !blink
  ldy #$573C : sty $2116
  lda !blink : and #$20 : beq +
  ldy #$200A : bra ++
+ ldy #$2001
++ sty $2118
  jsr Pressed : beq Main
  lda !page : inc : cmp.b #NPAGES : bne +
  lda #$00
+ sta !page
  lda #$80 : sta $2100
  %dma($5400,Map3,$0800)
  lda #$0F : sta $2100
  jsr Start
  bra Main
Type:
  jsr Pressed
  inc !wait
  lda !wait : and #$03 : bne Main
  ldy.w $0000,x : sty $2116
  ldy.w $0002,x : sty $2118
  ldy.w $0004,x : sty $2118
  rep #$20
  lda.w $0000,x : clc : adc #$0020 : sta $2116
  sep #$20
  ldy.w $0006,x : sty $2118
  ldy.w $0008,x : sty $2118
  rep #$20
  txa : clc : adc #$000A : sta !ptr
  sep #$20
  jmp Main
Start:
  rep #$20
  lda !page : and #$00FF : asl : tax
  lda.w Ptr,x : sta !ptr
  sep #$20
  stz !wait : stz !blink
  rts
Pressed:
- lda $4212 : and #$01 : bne -
  lda $4218 : and #$80 : pha
  eor !old : sta !old+1
  lda $01,s : and !old+1 : sta !old+1
  pla : sta !old
  lda !old+1
  rts
Nmi:
  pha : lda $4210 : pla
Rti:
  rti
Pal3: incbin "pal3.bin"
Pal1: incbin "pal1.bin"
;PAGES
org $018000
Chr1: incbin "chr1.bin"
Chr1End:
org $028000
Chr3: incbin "chr3.bin"
Chr3End:
Map1: incbin "map1.bin"
Map3: incbin "map3.bin"
org $03FFFF
db $00
