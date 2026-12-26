"""Writes demo/help.json: the prepared explanations for the demo game."""
import json,os
W=lambda t,k,r,d,en,fr:dict(t=t,k=k,r=r,c=True,d=d,en=en,fr=fr)
p=lambda t:dict(t=t,k=t,r=t,c=False,d=t,en='',fr='')
L=lambda words,en,fr,speaker='',note_en='',note_fr='':dict(speaker=speaker,text=''.join(w['t'] for w in words),words=words,en=en,fr=fr,note=note_en,note_fr=note_fr)
pages=[
 [L([W('ようこそ','ようこそ','ようこそ','ようこそ','welcome','bienvenue'),p('、'),W('たびのひと','旅の人','たびのひと','旅人','traveller','voyageur'),p('。')],'Welcome, traveller.','Bienvenue, voyageur.'),
  L([W('ここ','ここ','ここ','ここ','here, this place','ici'),p('は'),p('ヨミ'),p('の'),W('むら','村','むら','村','village','village'),p('です'),p('。')],'This is the village of Yomi.','Voici le village de Yomi.')],
 [L([W('むら','村','むら','村','village','village'),p('の'),W('きた','北','きた','北','north','nord'),p('に'),W('どうくつ','洞窟','どうくつ','洞窟','cave','grotte'),p('が'),W('ある','ある','ある','ある','there is','il y a'),p('。')],'There is a cave north of the village.','Il y a une grotte au nord du village.')],
 [L([p('でも'),W('よる','夜','よる','夜','night','nuit'),p('は'),W('あぶない','危ない','あぶない','危ない','dangerous','dangereux'),p('から'),p('、'),W('あさ','朝','あさ','朝','morning','matin'),p('まで'),W('まちなさい','待ちなさい','まちなさい','待つ','wait (firm, kind order)','attends (ordre ferme mais bienveillant)'),p('。')],'But the night is dangerous, so wait until morning.','Mais la nuit est dangereuse, alors attends le matin.')],
 [L([W('おなか','お腹','おなか','お腹','stomach','ventre'),p('が'),W('すいた','空いた','すいた','空く','became empty (I am hungry)','s’est vidé (j’ai faim)'),p('ニャ'),p('！')],'I’m hungry, meow!','J’ai faim, miaou !','ねこ'),
  L([W('さかな','魚','さかな','魚','fish','poisson'),p('を'),W('くれ','くれ','くれ','くれる','give me (blunt)','donne-moi (brusque)'),p('ニャ'),p('。')],'Give me fish, meow.','Donne-moi du poisson, miaou.','ねこ','ニャ is just how cats talk in games, and くれ is blunt: don’t copy it with strangers.','ニャ est la façon de parler des chats dans les jeux, et くれ est brusque : à éviter avec des inconnus.')],
 [L([W('たからばこ','宝箱','たからばこ','宝箱','treasure chest','coffre au trésor'),p('を'),W('あけた','開けた','あけた','開ける','opened','a ouvert'),p('！')],'You opened the treasure chest!','Tu as ouvert le coffre !'),
  L([W('ふるい','古い','ふるい','古い','old','vieux, vieille'),W('かぎ','鍵','かぎ','鍵','key','clé'),p('を'),W('てにいれた','手に入れた','てにいれた','手に入れる','obtained','a obtenu'),p('。')],'You got an old key.','Tu as obtenu une vieille clé.')],
 [L([p('さあ'),p('、'),W('ぼうけん','冒険','ぼうけん','冒険','adventure','aventure'),p('の'),W('はじまり','始まり','はじまり','始まり','beginning','début'),p('だ'),p('！')],'Now the adventure begins!','Allez, l’aventure commence !')],
]
here=os.path.dirname(os.path.abspath(__file__))+'/../../demo'
src=[s.replace('\n','').replace(' ','') for s in json.load(open(here+'/pages.json'))]
for s,pg in zip(src,pages):
    t=''.join(l['text'] for l in pg); s=s.replace('ねこ「','').replace('」','')
    assert t==s,(t,s)
json.dump([dict(lines=pg,langs=['en','fr']) for pg in pages],open(here+'/help.json','w'),ensure_ascii=False,indent=0)
