norom
org $000000
db "NES",$1A,1,1,0,0,0,0,0,0,0,0,0,0
base $C000
Reset:
  sei : cld
  ldx.b #$FF : txs
  lda.b #0 : sta.w $2000 : sta.w $2001
- bit.w $2002 : bpl -
- bit.w $2002 : bpl -
  lda.b #$3F : sta.w $2006 : lda.b #0 : sta.w $2006
  lda.b #$0F : sta.w $2007 : lda.b #$30 : sta.w $2007 : sta.w $2007 : sta.w $2007
  lda.b #$20 : sta.w $2006 : lda.b #0 : sta.w $2006
  tax
- lda.w Nt,x : sta.w $2007 : inx : bne -
- lda.w Nt+$100,x : sta.w $2007 : inx : bne -
- lda.w Nt+$200,x : sta.w $2007 : inx : bne -
- lda.w Nt+$300,x : sta.w $2007 : inx : bne -
- bit.w $2002 : bpl -
  lda.b #0 : sta.w $2005 : sta.w $2005
  lda.b #$0A : sta.w $2001
- jmp.w -
Rti: rti
Nt: incbin "nes_nt.bin"
base off
org $00400A
dw Rti,Reset,Rti
incbin "nes_chr.bin"
